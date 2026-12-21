export type TransactionType = "income" | "expense";

export type ExpenseKind = "fixed" | "variable";

export interface Transaction {
  id: string;
  type: TransactionType;
  year: number;
  month: number;
  day: number;
  majorCategory: string;
  minorCategory: string;
  memo: string;
  amount: number;
  paymentMethod?: string | null;
  expenseKind?: ExpenseKind | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionInput {
  type: TransactionType;
  year: number;
  month: number;
  day: number;
  majorCategory: string;
  minorCategory: string;
  memo?: string | null;
  amount: string | number;
  paymentMethod?: string | null;
  expenseKind?: ExpenseKind | null;
}

export interface CategoryGroup {
  major: string;
  minors: string[];
}

export interface CategoryTree {
  income: CategoryGroup[];
  expense: CategoryGroup[];
}

export interface LedgerStore {
  schemaVersion: number;
  updatedAt: string;
  categories: CategoryTree;
  paymentMethods: string[];
  transactions: Transaction[];
}

export interface SummaryBreakdownItem {
  label: string;
  amount: number;
  count: number;
  ratio: number;
}

export interface MinorSummaryBreakdownItem extends SummaryBreakdownItem {
  majorCategory: string;
  minorCategory: string;
}

export interface MonthlySummary {
  year: number;
  month: number;
  incomeTotal: number;
  expenseTotal: number;
  netBalance: number;
  fixedExpenseTotal: number;
  variableExpenseTotal: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  expenseByMajor: SummaryBreakdownItem[];
  expenseByMinor: MinorSummaryBreakdownItem[];
  expenseByPaymentMethod: SummaryBreakdownItem[];
  incomeByMajor: SummaryBreakdownItem[];
}

export interface CalendarDayCell {
  isCurrentMonth: boolean;
  day: number | null;
  dateKey: string | null;
  weekday: number;
  fixedExpense: number;
  variableExpense: number;
  expenseTotal: number;
  incomeTotal: number;
  transactions: Transaction[];
}

export interface CalendarMonth {
  year: number;
  month: number;
  daysInMonth: number;
  firstWeekday: number;
  weeks: CalendarDayCell[][];
}

export type DomainResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };
