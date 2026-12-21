import type {
  CategoryTree,
  DomainResult,
  ExpenseKind,
  TransactionInput,
  TransactionType,
} from "./types";

export const DEFAULT_EMPTY_MEMO = "내용 없음";
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return 0;
  }
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function validateYearMonth(year: number, month: number): DomainResult<{ year: number; month: number }> {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    return {
      ok: false,
      error: `연도는 ${MIN_YEAR}년부터 ${MAX_YEAR}년 사이의 정수여야 합니다.`,
    };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return {
      ok: false,
      error: "월은 1월부터 12월 사이의 정수여야 합니다.",
    };
  }
  return { ok: true, data: { year, month } };
}

export function validateDate(
  year: number,
  month: number,
  day: number,
): DomainResult<{ year: number; month: number; day: number }> {
  const ymResult = validateYearMonth(year, month);
  if (!ymResult.ok) {
    return ymResult;
  }
  const maxDay = getDaysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    return {
      ok: false,
      error: `${year}년 ${month}월의 날짜는 1일부터 ${maxDay}일 사이여야 합니다.`,
    };
  }
  return { ok: true, data: { year, month, day } };
}

export function parseAmountInput(raw: string | number): DomainResult<number> {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0 || !Number.isSafeInteger(raw)) {
      return {
        ok: false,
        error: "금액은 0 이상의 정수만 입력할 수 있습니다.",
      };
    }
    return { ok: true, data: raw };
  }

  if (typeof raw !== "string") {
    return { ok: false, error: "금액 형식이 올바르지 않습니다." };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "금액을 입력해 주세요." };
  }

  // Allow comma-separated integer numbers (e.g. "1,250,000" or "0")
  if (trimmed.startsWith("-")) {
    return { ok: false, error: "금액은 0 이상의 정수여야 합니다." };
  }

  const withoutCommas = trimmed.replaceAll(",", "");
  if (!/^\d+$/.test(withoutCommas)) {
    return {
      ok: false,
      error: "금액은 0 이상의 정수(쉼표 포함 가능)만 입력할 수 있습니다.",
    };
  }

  const parsed = Number(withoutCommas);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return { ok: false, error: "입력 가능한 금액 범위를 초과했습니다." };
  }

  return { ok: true, data: parsed };
}

export function normalizeMemo(raw?: string | null): string {
  if (!raw) return DEFAULT_EMPTY_MEMO;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_EMPTY_MEMO;
}

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function validateCategoryLabel(raw: string, labelName: string): DomainResult<string> {
  const normalized = normalizeName(raw);
  if (!normalized) {
    return { ok: false, error: `${labelName} 이름을 입력해 주세요.` };
  }
  if (normalized.length > 40) {
    return { ok: false, error: `${labelName} 이름은 40자 이하로 입력해 주세요.` };
  }
  return { ok: true, data: normalized };
}

export function hasCategory(
  categories: CategoryTree,
  type: TransactionType,
  majorCategory: string,
  minorCategory: string,
): boolean {
  const group = categories[type].find((item) => item.major === majorCategory);
  if (!group) return false;
  return group.minors.includes(minorCategory);
}

export interface NormalizedTransactionData {
  type: TransactionType;
  year: number;
  month: number;
  day: number;
  majorCategory: string;
  minorCategory: string;
  memo: string;
  amount: number;
  paymentMethod?: string;
  expenseKind?: ExpenseKind;
}

export function validateAndNormalizeTransactionInput(
  input: TransactionInput,
  categories: CategoryTree,
  paymentMethods: string[],
): DomainResult<NormalizedTransactionData> {
  if (input.type !== "income" && input.type !== "expense") {
    return { ok: false, error: "거래 유형은 수입 또는 지출이어야 합니다." };
  }

  const dateResult = validateDate(input.year, input.month, input.day);
  if (!dateResult.ok) {
    return dateResult;
  }

  const amountResult = parseAmountInput(input.amount);
  if (!amountResult.ok) {
    return amountResult;
  }

  const majorCategory = normalizeName(input.majorCategory ?? "");
  const minorCategory = normalizeName(input.minorCategory ?? "");

  if (!majorCategory || !minorCategory) {
    return { ok: false, error: "대분류와 소분류를 모두 선택해 주세요." };
  }

  if (!hasCategory(categories, input.type, majorCategory, minorCategory)) {
    return {
      ok: false,
      error: `선택한 범주(${majorCategory} > ${minorCategory})가 현재 ${
        input.type === "income" ? "수입" : "지출"
      } 범주 목록에 존재하지 않습니다.`,
    };
  }

  const memo = normalizeMemo(input.memo);

  if (input.type === "income") {
    return {
      ok: true,
      data: {
        type: "income",
        year: dateResult.data.year,
        month: dateResult.data.month,
        day: dateResult.data.day,
        majorCategory,
        minorCategory,
        memo,
        amount: amountResult.data,
        paymentMethod: undefined,
        expenseKind: undefined,
      },
    };
  }

  const paymentMethod = normalizeName(input.paymentMethod ?? "");
  if (!paymentMethod) {
    return { ok: false, error: "지출 거래에는 결제수단(지출구분)을 선택해 주세요." };
  }
  if (!paymentMethods.includes(paymentMethod)) {
    return {
      ok: false,
      error: `선택한 결제수단(${paymentMethod})이 등록되어 있지 않습니다.`,
    };
  }

  if (input.expenseKind !== "fixed" && input.expenseKind !== "variable") {
    return {
      ok: false,
      error: "지출 거래에는 고정지출 또는 변동지출 구분을 선택해 주세요.",
    };
  }

  return {
    ok: true,
    data: {
      type: "expense",
      year: dateResult.data.year,
      month: dateResult.data.month,
      day: dateResult.data.day,
      majorCategory,
      minorCategory,
      memo,
      amount: amountResult.data,
      paymentMethod,
      expenseKind: input.expenseKind,
    },
  };
}
