"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import type {
  CategoryTree,
  ExpenseKind,
  Transaction,
  TransactionInput,
  TransactionType,
} from "@/domain/types";
import { formatAmount } from "@/domain/ledger-logic";
import { getDaysInMonth, parseAmountInput } from "@/domain/validation";

interface TransactionModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialDate: { year: number; month: number; day: number };
  editingTransaction?: Transaction | null;
  categories: CategoryTree;
  paymentMethods: string[];
  onClose: () => void;
  onSave: (input: TransactionInput, editingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

function formatInputWithCommas(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  return Number(digits).toLocaleString("ko-KR");
}

export function TransactionModal({
  open,
  mode,
  initialDate,
  editingTransaction,
  categories,
  paymentMethods,
  onClose,
  onSave,
  onDelete,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>("expense");
  const [year, setYear] = useState(initialDate.year);
  const [month, setMonth] = useState(initialDate.month);
  const [day, setDay] = useState(initialDate.day);
  const [majorCategory, setMajorCategory] = useState("");
  const [minorCategory, setMinorCategory] = useState("");
  const [memo, setMemo] = useState("");
  const [amountText, setAmountText] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [expenseKind, setExpenseKind] = useState<ExpenseKind>("variable");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);

    if (mode === "edit" && editingTransaction) {
      setType(editingTransaction.type);
      setYear(editingTransaction.year);
      setMonth(editingTransaction.month);
      setDay(editingTransaction.day);
      setMajorCategory(editingTransaction.majorCategory);
      setMinorCategory(editingTransaction.minorCategory);
      setMemo(editingTransaction.memo === "내용 없음" ? "" : editingTransaction.memo);
      setAmountText(formatAmount(editingTransaction.amount));
      setPaymentMethod(editingTransaction.paymentMethod ?? paymentMethods[0] ?? "");
      setExpenseKind(editingTransaction.expenseKind ?? "variable");
      return;
    }

    const defaultType: TransactionType = "expense";
    const defaultMajor = categories[defaultType][0]?.major ?? "";
    const defaultMinor = categories[defaultType][0]?.minors[0] ?? "";
    setType(defaultType);
    setYear(initialDate.year);
    setMonth(initialDate.month);
    setDay(Math.min(initialDate.day, getDaysInMonth(initialDate.year, initialDate.month)));
    setMajorCategory(defaultMajor);
    setMinorCategory(defaultMinor);
    setMemo("");
    setAmountText("");
    setPaymentMethod(paymentMethods[0] ?? "");
    setExpenseKind("variable");
  }, [open, mode, editingTransaction, initialDate, categories, paymentMethods]);

  if (!open) return null;

  const currentGroups = categories[type];
  const selectedGroup = currentGroups.find((g) => g.major === majorCategory) ?? currentGroups[0];
  const availableMinors = selectedGroup?.minors ?? [];
  const maxDay = getDaysInMonth(year, month);

  function handleTypeSwitch(nextType: TransactionType) {
    setType(nextType);
    const groups = categories[nextType];
    const nextMajor = groups[0]?.major ?? "";
    const nextMinor = groups[0]?.minors[0] ?? "";
    setMajorCategory(nextMajor);
    setMinorCategory(nextMinor);
    if (nextType === "expense" && !paymentMethod) {
      setPaymentMethod(paymentMethods[0] ?? "");
    }
  }

  function handleMajorChange(nextMajor: string) {
    setMajorCategory(nextMajor);
    const grp = currentGroups.find((g) => g.major === nextMajor);
    setMinorCategory(grp?.minors[0] ?? "");
  }

  function handleQuickAddAmount(delta: number) {
    const parsed = parseAmountInput(amountText || "0");
    const current = parsed.ok ? parsed.data : 0;
    setAmountText(formatAmount(current + delta));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsedAmount = parseAmountInput(amountText);
    if (!parsedAmount.ok) {
      setError(parsedAmount.error);
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          type,
          year,
          month,
          day,
          majorCategory: selectedGroup?.major ?? majorCategory,
          minorCategory: availableMinors.includes(minorCategory)
            ? minorCategory
            : (availableMinors[0] ?? minorCategory),
          memo,
          amount: parsedAmount.data,
          paymentMethod: type === "expense" ? paymentMethod : undefined,
          expenseKind: type === "expense" ? expenseKind : undefined,
        },
        editingTransaction?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editingTransaction || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onDelete(editingTransaction.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제 중 오류가 발생했습니다.");
    } finally {
      setSaving(false);
    }
  }

  const dateString = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(
    Math.min(day, maxDay),
  ).padStart(2, "0")}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto animate-fade-in-up">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 backdrop-blur-sm border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            {mode === "edit" ? "거래 내역 수정" : "새 거래 기록"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 pb-safe space-y-4">
          {/* 수입 / 지출 전환 토글 */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100">
            <button
              type="button"
              onClick={() => handleTypeSwitch("expense")}
              className={`py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                type === "expense"
                  ? "bg-white text-rose-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              지출
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch("income")}
              className={`py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                type === "income"
                  ? "bg-white text-emerald-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              수입
            </button>
          </div>

          {/* 날짜 및 금액 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">날짜</label>
              <input
                type="date"
                value={dateString}
                onChange={(e) => {
                  const parts = e.target.value.split("-").map(Number);
                  if (parts.length === 3 && parts.every((n) => Number.isInteger(n))) {
                    setYear(parts[0]);
                    setMonth(parts[1]);
                    setDay(parts[2]);
                  }
                }}
                className="w-full px-3.5 py-2.5 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 num-tabular"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                금액 (원)
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={amountText}
                  onChange={(e) => setAmountText(formatInputWithCommas(e.target.value))}
                  placeholder="0"
                  className="w-full pl-3.5 pr-9 py-2.5 text-base font-bold text-right rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900 num-tabular"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  원
                </span>
              </div>
            </div>
          </div>

          {/* 빠른 금액 버튼 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "+1천", value: 1000 },
              { label: "+5천", value: 5000 },
              { label: "+1만", value: 10000 },
              { label: "+5만", value: 50000 },
              { label: "+10만", value: 100000 },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleQuickAddAmount(chip.value)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 active:scale-95 transition cursor-pointer num-tabular"
              >
                {chip.label}
              </button>
            ))}
            {amountText && (
              <button
                type="button"
                onClick={() => setAmountText("")}
                className="ml-auto px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                지우기
              </button>
            )}
          </div>

          {/* 대분류 & 소분류 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">대분류</label>
              <select
                value={selectedGroup?.major ?? ""}
                onChange={(e) => handleMajorChange(e.target.value)}
                className="w-full px-3 py-2.5 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
              >
                {currentGroups.map((group) => (
                  <option key={group.major} value={group.major}>
                    {group.major}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">소분류</label>
              <select
                value={availableMinors.includes(minorCategory) ? minorCategory : (availableMinors[0] ?? "")}
                onChange={(e) => setMinorCategory(e.target.value)}
                className="w-full px-3 py-2.5 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 focus:outline-none focus:bg-white focus:border-slate-900"
              >
                {availableMinors.map((minor) => (
                  <option key={minor} value={minor}>
                    {minor}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 지출 전용 필드: 고정/변동 + 결제수단 */}
          {type === "expense" && (
            <div className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  지출 성격
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExpenseKind("variable")}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      expenseKind === "variable"
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    변동지출
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseKind("fixed")}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      expenseKind === "fixed"
                        ? "border-amber-600 bg-amber-50 text-amber-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    고정지출
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  결제수단 (지출구분)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {paymentMethods.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        paymentMethod === method
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 내용(메모) */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              내용 (메모)
            </label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="비워두면 '내용 없음'으로 저장됩니다"
              maxLength={120}
              className="w-full px-3.5 py-2.5 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            {mode === "edit" && onDelete && editingTransaction && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className={`inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                  confirmDelete
                    ? "bg-rose-600 text-white hover:bg-rose-700"
                    : "bg-rose-50 text-rose-600 hover:bg-rose-100"
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmDelete ? "정말 삭제" : "삭제"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer ml-auto"
            >
              취소
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
            >
              {saving ? "저장 중..." : mode === "edit" ? "수정 저장" : "기록 추가"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
