"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  calculateMonthlySummary,
  filterTransactionsByMonth,
  formatAmount,
  formatKRW,
} from "@/domain/ledger-logic";
import type { Transaction } from "@/domain/types";

interface DashboardViewProps {
  year: number;
  month: number;
  transactions: Transaction[];
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => Promise<void>;
}

type FilterMode = "all" | "income" | "expense" | "fixed" | "variable";

const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

export function DashboardView({
  year,
  month,
  transactions,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
}: DashboardViewProps) {
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const summary = useMemo(
    () => calculateMonthlySummary(transactions, year, month),
    [transactions, year, month],
  );

  const monthlyTransactions = useMemo(
    () => filterTransactionsByMonth(transactions, year, month),
    [transactions, year, month],
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthlyTransactions.filter((tx) => {
      if (filterMode === "income" && tx.type !== "income") return false;
      if (filterMode === "expense" && tx.type !== "expense") return false;
      if (filterMode === "fixed" && !(tx.type === "expense" && tx.expenseKind === "fixed")) {
        return false;
      }
      if (
        filterMode === "variable" &&
        !(tx.type === "expense" && tx.expenseKind === "variable")
      ) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        tx.memo,
        tx.majorCategory,
        tx.minorCategory,
        tx.paymentMethod ?? "",
        String(tx.day),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [monthlyTransactions, filterMode, searchQuery]);

  async function handleQuickDelete(tx: Transaction) {
    if (deletingId !== tx.id) {
      setDeletingId(tx.id);
      return;
    }
    setDeletingId(null);
    await onDeleteTransaction(tx);
  }

  return (
    <div className="space-y-5 animate-fade-in-up">
      {/* 요약 카드 3종 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">수입 합계</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ArrowDownLeft className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-extrabold text-emerald-600 num-tabular tracking-tight">
            +{formatKRW(summary.incomeTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 num-tabular">
            수입 {summary.incomeCount}건
          </p>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">지출 합계</span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-extrabold text-rose-600 num-tabular tracking-tight">
            -{formatKRW(summary.expenseTotal)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 num-tabular">
            <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700">
              고정 {formatAmount(summary.fixedExpenseTotal)}
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700">
              변동 {formatAmount(summary.variableExpenseTotal)}
            </span>
          </div>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">순수지 (수입 - 지출)</span>
            <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <p
            className={`mt-2.5 text-2xl font-extrabold num-tabular tracking-tight ${
              summary.netBalance >= 0 ? "text-slate-900" : "text-rose-600"
            }`}
          >
            {summary.netBalance > 0 ? "+" : ""}
            {formatKRW(summary.netBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500 num-tabular">
            전체 거래 {summary.transactionCount}건
          </p>
        </div>
      </div>

      {/* 필터 & 검색 & 추가 바 */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "전체" },
                { id: "expense", label: "지출" },
                { id: "income", label: "수입" },
                { id: "fixed", label: "고정지출" },
                { id: "variable", label: "변동지출" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilterMode(item.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  filterMode === item.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onAddTransaction}
            className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 active:scale-95 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>거래 추가</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="내용, 대분류, 소분류, 결제수단으로 검색..."
            className="w-full pl-9 pr-4 py-2 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900"
          />
        </div>
      </div>

      {/* 거래 내역 목록 */}
      <div className="surface-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {year}년 {month}월 거래 내역 ({filteredTransactions.length}건)
          </h3>
          <span className="hidden md:inline text-xs text-slate-400">
            행을 더블클릭하면 빠르게 수정할 수 있습니다
          </span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-600">
              {monthlyTransactions.length === 0
                ? `${year}년 ${month}월에 기록된 거래가 아직 없습니다.`
                : "검색 조건에 맞는 거래 내역이 없습니다."}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              아래 ‘거래 추가’ 버튼을 눌러 첫 수입이나 지출을 기록해 보세요.
            </p>
            <button
              type="button"
              onClick={onAddTransaction}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>새 거래 기록하기</span>
            </button>
          </div>
        ) : (
          <>
            {/* 데스크톱 / iPad 가로 테이블 */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">날짜</th>
                    <th className="py-3 px-3">구분</th>
                    <th className="py-3 px-3">범주</th>
                    <th className="py-3 px-3">내용</th>
                    <th className="py-3 px-3">결제수단</th>
                    <th className="py-3 px-4 text-right">금액</th>
                    <th className="py-3 px-4 text-right">작업</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTransactions.map((tx) => {
                    const weekday = WEEKDAY_NAMES[new Date(tx.year, tx.month - 1, tx.day).getDay()];
                    return (
                      <tr
                        key={tx.id}
                        onDoubleClick={() => onEditTransaction(tx)}
                        className="hover:bg-slate-50/80 transition cursor-pointer select-none"
                      >
                        <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-700 num-tabular">
                          {tx.month}.{String(tx.day).padStart(2, "0")}{" "}
                          <span className="text-xs text-slate-400">({weekday})</span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {tx.type === "income" ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700">
                              수입
                            </span>
                          ) : tx.expenseKind === "fixed" ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700">
                              고정지출
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700">
                              변동지출
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-800 font-medium">
                          {tx.majorCategory}{" "}
                          <span className="text-slate-400 font-normal">&gt; {tx.minorCategory}</span>
                        </td>
                        <td className="py-3 px-3 text-slate-700 max-w-xs truncate">{tx.memo}</td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-500">
                          {tx.type === "expense" ? tx.paymentMethod : "-"}
                        </td>
                        <td
                          className={`py-3 px-4 whitespace-nowrap text-right font-bold num-tabular ${
                            tx.type === "income" ? "text-emerald-600" : "text-slate-900"
                          }`}
                        >
                          {tx.type === "income" ? "+" : "-"}
                          {formatKRW(tx.amount)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              aria-label="수정"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickDelete(tx)}
                              aria-label="삭제"
                              className={`px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                deletingId === tx.id
                                  ? "bg-rose-600 text-white"
                                  : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              }`}
                            >
                              {deletingId === tx.id ? "삭제확인" : <Trash2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 모바일 카드 리스트 (iPhone / iPad 세로) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredTransactions.map((tx) => {
                const weekday = WEEKDAY_NAMES[new Date(tx.year, tx.month - 1, tx.day).getDay()];
                return (
                  <div
                    key={tx.id}
                    onClick={() => onEditTransaction(tx)}
                    className="px-4 py-3.5 active:bg-slate-50 transition cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700 num-tabular">
                          {tx.month}/{tx.day}({weekday})
                        </span>
                        <span>·</span>
                        {tx.type === "income" ? (
                          <span className="text-emerald-600 font-semibold">수입</span>
                        ) : (
                          <span
                            className={`font-semibold ${
                              tx.expenseKind === "fixed" ? "text-amber-600" : "text-blue-600"
                            }`}
                          >
                            {tx.expenseKind === "fixed" ? "고정" : "변동"}
                          </span>
                        )}
                        {tx.type === "expense" && tx.paymentMethod && (
                          <>
                            <span>·</span>
                            <span className="truncate">{tx.paymentMethod}</span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                        {tx.memo}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {tx.majorCategory} &gt; {tx.minorCategory}
                      </p>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span
                        className={`text-sm font-extrabold num-tabular ${
                          tx.type === "income" ? "text-emerald-600" : "text-slate-900"
                        }`}
                      >
                        {tx.type === "income" ? "+" : "-"}
                        {formatKRW(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickDelete(tx);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          deletingId === tx.id
                            ? "bg-rose-600 text-white"
                            : "text-slate-400 hover:text-rose-600"
                        }`}
                      >
                        {deletingId === tx.id ? "삭제확인" : "삭제"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
