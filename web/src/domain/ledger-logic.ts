import { cloneCategoryTree } from "./defaults";
import type {
  CalendarDayCell,
  CalendarMonth,
  DomainResult,
  MinorSummaryBreakdownItem,
  MonthlySummary,
  SummaryBreakdownItem,
  Transaction,
  TransactionInput,
  TransactionType,
  LedgerStore,
} from "./types";
import {
  getDaysInMonth,
  validateAndNormalizeTransactionInput,
  validateCategoryLabel,
  validateYearMonth,
} from "./validation";

export function formatAmount(amount: number): string {
  return Math.trunc(amount).toLocaleString("ko-KR");
}

export function formatKRW(amount: number): string {
  return `${formatAmount(amount)}원`;
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function sortTransactions(transactions: Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    if (a.day !== b.day) return a.day - b.day;
    if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
    return a.id.localeCompare(b.id);
  });
}

export function filterTransactionsByMonth(
  transactions: Transaction[],
  year: number,
  month: number,
): Transaction[] {
  return sortTransactions(
    transactions.filter((tx) => tx.year === year && tx.month === month),
  );
}

export function getAvailableYears(
  transactions: Transaction[],
  referenceYear = new Date().getFullYear(),
): number[] {
  const yearSet = new Set<number>([referenceYear - 1, referenceYear, referenceYear + 1]);
  for (const tx of transactions) {
    yearSet.add(tx.year);
  }
  return Array.from(yearSet).sort((a, b) => b - a);
}

function toBreakdownList(
  map: Map<string, { amount: number; count: number }>,
  total: number,
): SummaryBreakdownItem[] {
  return Array.from(map.entries())
    .map(([label, stats]) => ({
      label,
      amount: stats.amount,
      count: stats.count,
      ratio: total > 0 ? stats.amount / total : 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, "ko"));
}

export function calculateMonthlySummary(
  transactions: Transaction[],
  year: number,
  month: number,
): MonthlySummary {
  const monthly = filterTransactionsByMonth(transactions, year, month);

  let incomeTotal = 0;
  let expenseTotal = 0;
  let fixedExpenseTotal = 0;
  let variableExpenseTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  const expenseMajorMap = new Map<string, { amount: number; count: number }>();
  const expenseMinorMap = new Map<
    string,
    { majorCategory: string; minorCategory: string; amount: number; count: number }
  >();
  const paymentMethodMap = new Map<string, { amount: number; count: number }>();
  const incomeMajorMap = new Map<string, { amount: number; count: number }>();

  for (const tx of monthly) {
    if (tx.type === "income") {
      incomeTotal += tx.amount;
      incomeCount += 1;
      const existing = incomeMajorMap.get(tx.majorCategory) ?? { amount: 0, count: 0 };
      existing.amount += tx.amount;
      existing.count += 1;
      incomeMajorMap.set(tx.majorCategory, existing);
      continue;
    }

    expenseTotal += tx.amount;
    expenseCount += 1;

    if (tx.expenseKind === "fixed") {
      fixedExpenseTotal += tx.amount;
    } else {
      variableExpenseTotal += tx.amount;
    }

    const majorEntry = expenseMajorMap.get(tx.majorCategory) ?? { amount: 0, count: 0 };
    majorEntry.amount += tx.amount;
    majorEntry.count += 1;
    expenseMajorMap.set(tx.majorCategory, majorEntry);

    const minorKey = `${tx.majorCategory} > ${tx.minorCategory}`;
    const minorEntry = expenseMinorMap.get(minorKey) ?? {
      majorCategory: tx.majorCategory,
      minorCategory: tx.minorCategory,
      amount: 0,
      count: 0,
    };
    minorEntry.amount += tx.amount;
    minorEntry.count += 1;
    expenseMinorMap.set(minorKey, minorEntry);

    const methodName = tx.paymentMethod || "미지정";
    const methodEntry = paymentMethodMap.get(methodName) ?? { amount: 0, count: 0 };
    methodEntry.amount += tx.amount;
    methodEntry.count += 1;
    paymentMethodMap.set(methodName, methodEntry);
  }

  const expenseByMinor: MinorSummaryBreakdownItem[] = Array.from(expenseMinorMap.entries())
    .map(([label, entry]) => ({
      label,
      majorCategory: entry.majorCategory,
      minorCategory: entry.minorCategory,
      amount: entry.amount,
      count: entry.count,
      ratio: expenseTotal > 0 ? entry.amount / expenseTotal : 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, "ko"));

  return {
    year,
    month,
    incomeTotal,
    expenseTotal,
    netBalance: incomeTotal - expenseTotal,
    fixedExpenseTotal,
    variableExpenseTotal,
    transactionCount: monthly.length,
    incomeCount,
    expenseCount,
    expenseByMajor: toBreakdownList(expenseMajorMap, expenseTotal),
    expenseByMinor,
    expenseByPaymentMethod: toBreakdownList(paymentMethodMap, expenseTotal),
    incomeByMajor: toBreakdownList(incomeMajorMap, incomeTotal),
  };
}

export function buildCalendarMonth(
  transactions: Transaction[],
  year: number,
  month: number,
): CalendarMonth {
  const ymValidation = validateYearMonth(year, month);
  if (!ymValidation.ok) {
    throw new Error(ymValidation.error);
  }

  const daysInMonth = getDaysInMonth(year, month);
  // Sunday = 0, Monday = 1, ..., Saturday = 6
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const monthly = filterTransactionsByMonth(transactions, year, month);

  const byDay = new Map<number, Transaction[]>();
  for (const tx of monthly) {
    const list = byDay.get(tx.day) ?? [];
    list.push(tx);
    byDay.set(tx.day, list);
  }

  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({
      isCurrentMonth: false,
      day: null,
      dateKey: null,
      weekday: i,
      fixedExpense: 0,
      variableExpense: 0,
      expenseTotal: 0,
      incomeTotal: 0,
      transactions: [],
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dayTransactions = byDay.get(day) ?? [];
    let fixedExpense = 0;
    let variableExpense = 0;
    let incomeTotal = 0;

    for (const tx of dayTransactions) {
      if (tx.type === "income") {
        incomeTotal += tx.amount;
      } else if (tx.expenseKind === "fixed") {
        fixedExpense += tx.amount;
      } else {
        variableExpense += tx.amount;
      }
    }

    cells.push({
      isCurrentMonth: true,
      day,
      dateKey: formatDateKey(year, month, day),
      weekday: (firstWeekday + day - 1) % 7,
      fixedExpense,
      variableExpense,
      expenseTotal: fixedExpense + variableExpense,
      incomeTotal,
      transactions: dayTransactions,
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push({
      isCurrentMonth: false,
      day: null,
      dateKey: null,
      weekday: cells.length % 7,
      fixedExpense: 0,
      variableExpense: 0,
      expenseTotal: 0,
      incomeTotal: 0,
      transactions: [],
    });
  }

  const weeks: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  return {
    year,
    month,
    daysInMonth,
    firstWeekday,
    weeks,
  };
}

export function createTransactionInStore(
  store: LedgerStore,
  input: TransactionInput,
  id: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; transaction: Transaction }> {
  const normalized = validateAndNormalizeTransactionInput(
    input,
    store.categories,
    store.paymentMethods,
  );
  if (!normalized.ok) {
    return normalized;
  }

  const timestamp = now.toISOString();
  const transaction: Transaction = {
    id,
    ...normalized.data,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return {
    ok: true,
    data: {
      transaction,
      store: {
        ...store,
        updatedAt: timestamp,
        transactions: sortTransactions([...store.transactions, transaction]),
      },
    },
  };
}

export function updateTransactionInStore(
  store: LedgerStore,
  id: string,
  input: TransactionInput,
  now = new Date(),
): DomainResult<{ store: LedgerStore; transaction: Transaction }> {
  const existing = store.transactions.find((tx) => tx.id === id);
  if (!existing) {
    return { ok: false, error: "수정하려는 거래 내역을 찾을 수 없습니다.", code: "NOT_FOUND" };
  }

  const normalized = validateAndNormalizeTransactionInput(
    input,
    store.categories,
    store.paymentMethods,
  );
  if (!normalized.ok) {
    return normalized;
  }

  const timestamp = now.toISOString();
  const updated: Transaction = {
    id: existing.id,
    ...normalized.data,
    createdAt: existing.createdAt,
    updatedAt: timestamp,
  };

  return {
    ok: true,
    data: {
      transaction: updated,
      store: {
        ...store,
        updatedAt: timestamp,
        transactions: sortTransactions(
          store.transactions.map((tx) => (tx.id === id ? updated : tx)),
        ),
      },
    },
  };
}

export function deleteTransactionInStore(
  store: LedgerStore,
  id: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; deleted: Transaction }> {
  const existing = store.transactions.find((tx) => tx.id === id);
  if (!existing) {
    return { ok: false, error: "삭제하려는 거래 내역을 찾을 수 없습니다.", code: "NOT_FOUND" };
  }

  return {
    ok: true,
    data: {
      deleted: existing,
      store: {
        ...store,
        updatedAt: now.toISOString(),
        transactions: store.transactions.filter((tx) => tx.id !== id),
      },
    },
  };
}

export function addMajorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  majorName: string,
  initialMinor?: string,
  now = new Date(),
): DomainResult<LedgerStore> {
  const majorResult = validateCategoryLabel(majorName, "대분류");
  if (!majorResult.ok) return majorResult;

  const categories = cloneCategoryTree(store.categories);
  if (categories[type].some((g) => g.major === majorResult.data)) {
    return { ok: false, error: `이미 존재하는 대분류(${majorResult.data})입니다.` };
  }

  const minors: string[] = [];
  if (initialMinor && initialMinor.trim()) {
    const minorResult = validateCategoryLabel(initialMinor, "소분류");
    if (!minorResult.ok) return minorResult;
    minors.push(minorResult.data);
  } else {
    minors.push("기타");
  }

  categories[type].push({ major: majorResult.data, minors });

  return {
    ok: true,
    data: {
      ...store,
      updatedAt: now.toISOString(),
      categories,
    },
  };
}

export function addMinorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  majorName: string,
  minorName: string,
  now = new Date(),
): DomainResult<LedgerStore> {
  const minorResult = validateCategoryLabel(minorName, "소분류");
  if (!minorResult.ok) return minorResult;

  const categories = cloneCategoryTree(store.categories);
  const group = categories[type].find((g) => g.major === majorName);
  if (!group) {
    return { ok: false, error: `대분류(${majorName})를 찾을 수 없습니다.` };
  }
  if (group.minors.includes(minorResult.data)) {
    return {
      ok: false,
      error: `${majorName} 안에 이미 존재하는 소분류(${minorResult.data})입니다.`,
    };
  }

  group.minors.push(minorResult.data);

  return {
    ok: true,
    data: {
      ...store,
      updatedAt: now.toISOString(),
      categories,
    },
  };
}

export function renameMajorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  oldMajor: string,
  newMajorRaw: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; affectedTransactions: number }> {
  const newMajorResult = validateCategoryLabel(newMajorRaw, "대분류");
  if (!newMajorResult.ok) return newMajorResult;
  const newMajor = newMajorResult.data;

  const categories = cloneCategoryTree(store.categories);
  const group = categories[type].find((g) => g.major === oldMajor);
  if (!group) {
    return { ok: false, error: `대분류(${oldMajor})를 찾을 수 없습니다.` };
  }
  if (oldMajor === newMajor) {
    return { ok: true, data: { store, affectedTransactions: 0 } };
  }
  if (categories[type].some((g) => g.major === newMajor)) {
    return { ok: false, error: `이미 존재하는 대분류(${newMajor})입니다.` };
  }

  group.major = newMajor;
  const timestamp = now.toISOString();
  let affectedTransactions = 0;

  const transactions = store.transactions.map((tx) => {
    if (tx.type === type && tx.majorCategory === oldMajor) {
      affectedTransactions += 1;
      return { ...tx, majorCategory: newMajor, updatedAt: timestamp };
    }
    return tx;
  });

  return {
    ok: true,
    data: {
      affectedTransactions,
      store: {
        ...store,
        updatedAt: timestamp,
        categories,
        transactions,
      },
    },
  };
}

export function renameMinorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  majorName: string,
  oldMinor: string,
  newMinorRaw: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; affectedTransactions: number }> {
  const newMinorResult = validateCategoryLabel(newMinorRaw, "소분류");
  if (!newMinorResult.ok) return newMinorResult;
  const newMinor = newMinorResult.data;

  const categories = cloneCategoryTree(store.categories);
  const group = categories[type].find((g) => g.major === majorName);
  if (!group) {
    return { ok: false, error: `대분류(${majorName})를 찾을 수 없습니다.` };
  }
  const index = group.minors.indexOf(oldMinor);
  if (index === -1) {
    return { ok: false, error: `소분류(${oldMinor})를 찾을 수 없습니다.` };
  }
  if (oldMinor === newMinor) {
    return { ok: true, data: { store, affectedTransactions: 0 } };
  }
  if (group.minors.includes(newMinor)) {
    return {
      ok: false,
      error: `${majorName} 안에 이미 존재하는 소분류(${newMinor})입니다.`,
    };
  }

  group.minors[index] = newMinor;
  const timestamp = now.toISOString();
  let affectedTransactions = 0;

  const transactions = store.transactions.map((tx) => {
    if (
      tx.type === type &&
      tx.majorCategory === majorName &&
      tx.minorCategory === oldMinor
    ) {
      affectedTransactions += 1;
      return { ...tx, minorCategory: newMinor, updatedAt: timestamp };
    }
    return tx;
  });

  return {
    ok: true,
    data: {
      affectedTransactions,
      store: {
        ...store,
        updatedAt: timestamp,
        categories,
        transactions,
      },
    },
  };
}

export function deleteMajorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  majorName: string,
  migrateTo?: { majorCategory: string; minorCategory: string },
  now = new Date(),
): DomainResult<{ store: LedgerStore; migratedCount: number }> {
  const categories = cloneCategoryTree(store.categories);
  const exists = categories[type].some((g) => g.major === majorName);
  if (!exists) {
    return { ok: false, error: `대분류(${majorName})를 찾을 수 없습니다.` };
  }

  const inUseCount = store.transactions.filter(
    (tx) => tx.type === type && tx.majorCategory === majorName,
  ).length;

  if (inUseCount > 0 && !migrateTo) {
    return {
      ok: false,
      code: "CATEGORY_IN_USE",
      error: `'${majorName}' 대분류는 현재 ${inUseCount}건의 거래에서 사용 중이어서 바로 삭제할 수 없습니다. 다른 범주로 이관한 뒤 삭제해 주세요.`,
    };
  }

  if (categories[type].length <= 1) {
    return {
      ok: false,
      error: "최소 1개 이상의 대분류는 유지되어야 합니다.",
    };
  }

  let migratedCount = 0;
  const timestamp = now.toISOString();
  let nextTransactions = store.transactions;

  if (migrateTo) {
    if (migrateTo.majorCategory === majorName) {
      return {
        ok: false,
        error: "삭제할 대분류와 다른 대분류를 이관 대상으로 선택해 주세요.",
      };
    }
    const targetGroup = categories[type].find((g) => g.major === migrateTo.majorCategory);
    if (!targetGroup || !targetGroup.minors.includes(migrateTo.minorCategory)) {
      return {
        ok: false,
        error: "이관 대상 범주가 올바르지 않습니다.",
      };
    }
    nextTransactions = store.transactions.map((tx) => {
      if (tx.type === type && tx.majorCategory === majorName) {
        migratedCount += 1;
        return {
          ...tx,
          majorCategory: migrateTo.majorCategory,
          minorCategory: migrateTo.minorCategory,
          updatedAt: timestamp,
        };
      }
      return tx;
    });
  }

  categories[type] = categories[type].filter((g) => g.major !== majorName);

  return {
    ok: true,
    data: {
      migratedCount,
      store: {
        ...store,
        updatedAt: timestamp,
        categories,
        transactions: nextTransactions,
      },
    },
  };
}

export function deleteMinorCategoryInStore(
  store: LedgerStore,
  type: TransactionType,
  majorName: string,
  minorName: string,
  migrateTo?: { majorCategory: string; minorCategory: string },
  now = new Date(),
): DomainResult<{ store: LedgerStore; migratedCount: number }> {
  const categories = cloneCategoryTree(store.categories);
  const group = categories[type].find((g) => g.major === majorName);
  if (!group || !group.minors.includes(minorName)) {
    return { ok: false, error: `소분류(${majorName} > ${minorName})를 찾을 수 없습니다.` };
  }

  if (group.minors.length <= 1) {
    return {
      ok: false,
      error: `'${majorName}' 대분류에는 최소 1개의 소분류가 필요합니다. 대분류 삭제를 이용해 주세요.`,
    };
  }

  const inUseCount = store.transactions.filter(
    (tx) =>
      tx.type === type &&
      tx.majorCategory === majorName &&
      tx.minorCategory === minorName,
  ).length;

  if (inUseCount > 0 && !migrateTo) {
    return {
      ok: false,
      code: "CATEGORY_IN_USE",
      error: `'${majorName} > ${minorName}' 소분류는 현재 ${inUseCount}건의 거래에서 사용 중이어서 바로 삭제할 수 없습니다. 다른 범주로 이관한 뒤 삭제해 주세요.`,
    };
  }

  let migratedCount = 0;
  const timestamp = now.toISOString();
  let nextTransactions = store.transactions;

  if (migrateTo) {
    if (
      migrateTo.majorCategory === majorName &&
      migrateTo.minorCategory === minorName
    ) {
      return {
        ok: false,
        error: "삭제할 소분류와 다른 범주를 이관 대상으로 선택해 주세요.",
      };
    }
    const targetGroup = categories[type].find((g) => g.major === migrateTo.majorCategory);
    if (!targetGroup || !targetGroup.minors.includes(migrateTo.minorCategory)) {
      return {
        ok: false,
        error: "이관 대상 범주가 올바르지 않습니다.",
      };
    }
    nextTransactions = store.transactions.map((tx) => {
      if (
        tx.type === type &&
        tx.majorCategory === majorName &&
        tx.minorCategory === minorName
      ) {
        migratedCount += 1;
        return {
          ...tx,
          majorCategory: migrateTo.majorCategory,
          minorCategory: migrateTo.minorCategory,
          updatedAt: timestamp,
        };
      }
      return tx;
    });
  }

  group.minors = group.minors.filter((m) => m !== minorName);

  return {
    ok: true,
    data: {
      migratedCount,
      store: {
        ...store,
        updatedAt: timestamp,
        categories,
        transactions: nextTransactions,
      },
    },
  };
}

export function addPaymentMethodInStore(
  store: LedgerStore,
  nameRaw: string,
  now = new Date(),
): DomainResult<LedgerStore> {
  const nameResult = validateCategoryLabel(nameRaw, "결제수단");
  if (!nameResult.ok) return nameResult;

  if (store.paymentMethods.includes(nameResult.data)) {
    return { ok: false, error: `이미 존재하는 결제수단(${nameResult.data})입니다.` };
  }

  return {
    ok: true,
    data: {
      ...store,
      updatedAt: now.toISOString(),
      paymentMethods: [...store.paymentMethods, nameResult.data],
    },
  };
}

export function renamePaymentMethodInStore(
  store: LedgerStore,
  oldName: string,
  newNameRaw: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; affectedTransactions: number }> {
  const newNameResult = validateCategoryLabel(newNameRaw, "결제수단");
  if (!newNameResult.ok) return newNameResult;
  const newName = newNameResult.data;

  const index = store.paymentMethods.indexOf(oldName);
  if (index === -1) {
    return { ok: false, error: `결제수단(${oldName})을 찾을 수 없습니다.` };
  }
  if (oldName === newName) {
    return { ok: true, data: { store, affectedTransactions: 0 } };
  }
  if (store.paymentMethods.includes(newName)) {
    return { ok: false, error: `이미 존재하는 결제수단(${newName})입니다.` };
  }

  const nextMethods = [...store.paymentMethods];
  nextMethods[index] = newName;
  const timestamp = now.toISOString();
  let affectedTransactions = 0;

  const transactions = store.transactions.map((tx) => {
    if (tx.type === "expense" && tx.paymentMethod === oldName) {
      affectedTransactions += 1;
      return { ...tx, paymentMethod: newName, updatedAt: timestamp };
    }
    return tx;
  });

  return {
    ok: true,
    data: {
      affectedTransactions,
      store: {
        ...store,
        updatedAt: timestamp,
        paymentMethods: nextMethods,
        transactions,
      },
    },
  };
}

export function deletePaymentMethodInStore(
  store: LedgerStore,
  name: string,
  migrateTo?: string,
  now = new Date(),
): DomainResult<{ store: LedgerStore; migratedCount: number }> {
  if (!store.paymentMethods.includes(name)) {
    return { ok: false, error: `결제수단(${name})을 찾을 수 없습니다.` };
  }

  if (store.paymentMethods.length <= 1) {
    return { ok: false, error: "최소 1개 이상의 결제수단은 유지되어야 합니다." };
  }

  const inUseCount = store.transactions.filter(
    (tx) => tx.type === "expense" && tx.paymentMethod === name,
  ).length;

  if (inUseCount > 0 && !migrateTo) {
    return {
      ok: false,
      code: "PAYMENT_METHOD_IN_USE",
      error: `'${name}' 결제수단은 현재 ${inUseCount}건의 지출 내역에서 사용 중이어서 바로 삭제할 수 없습니다. 다른 결제수단으로 이관한 뒤 삭제해 주세요.`,
    };
  }

  let migratedCount = 0;
  const timestamp = now.toISOString();
  let nextTransactions = store.transactions;

  if (migrateTo) {
    if (migrateTo === name) {
      return { ok: false, error: "삭제할 결제수단과 다른 결제수단을 선택해 주세요." };
    }
    if (!store.paymentMethods.includes(migrateTo)) {
      return { ok: false, error: `이관 대상 결제수단(${migrateTo})을 찾을 수 없습니다.` };
    }
    nextTransactions = store.transactions.map((tx) => {
      if (tx.type === "expense" && tx.paymentMethod === name) {
        migratedCount += 1;
        return { ...tx, paymentMethod: migrateTo, updatedAt: timestamp };
      }
      return tx;
    });
  }

  return {
    ok: true,
    data: {
      migratedCount,
      store: {
        ...store,
        updatedAt: timestamp,
        paymentMethods: store.paymentMethods.filter((m) => m !== name),
        transactions: nextTransactions,
      },
    },
  };
}
