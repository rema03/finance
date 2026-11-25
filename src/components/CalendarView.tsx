"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { buildCalendarMonth, formatAmount, formatKRW } from "@/domain/ledger-logic";
import type { Transaction } from "@/domain/types";

interface CalendarViewProps {
  year: number;
  month: number;
  transactions: Transaction[];
  onAddAtDate: (day: number) => void;
  onEditTransaction: (tx: Transaction) => void;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function formatCompactMoney(amount: number): string {
  if (amount === 0) return "";
  if (amount >= 100000) {
    const man = Math.round(amount / 1000) / 10;
    return `${man % 1 === 0 ? man.toFixed(0) : man}만`;
  }
  return formatAmount(amount);
}

export function CalendarView({
  year,
  month,
  transactions,
  onAddAtDate,
  onEditTransaction,
}: CalendarViewProps) {
  const calendar = useMemo(
    () => buildCalendarMonth(transactions, year, month),
    [transactions, year, month],
  );

  const today = new Date();
  const isThisMonth = today.getFullYear() === year && today.getMonth() + 1 === month;
  const defaultDay = isThisMonth ? today.getDate() : 1;
  const [selectedDay, setSelectedDay] = useState<number>(defaultDay);

  useEffect(() => {
    setSelectedDay(isThisMonth ? today.getDate() : 1);
  }, [year, month, isThisMonth]);

  const selectedCell = useMemo(() => {
    for (const week of calendar.weeks) {
      for (const cell of week) {
        if (cell.isCurrentMonth && cell.day === selectedDay) {
          return cell;
        }
      }
    }
    return null;
  }, [calendar, selectedDay]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fade-in-up">
      {/* 달력 격자 */}
      <div className="lg:col-span-8 surface-card p-3 sm:p-5">
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-sm font-bold text-slate-900">
            {year}년 {month}월 소비달력
          </h3>
          <div className="flex items-center gap-2.5 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-amber-700">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              고정
            </span>
            <span className="inline-flex items-center gap-1 text-blue-700">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              변동
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              수입
            </span>
          </div>
        </div>

        {/* 요일 헤더 (일~토) */}
        <div className="grid grid-cols-7 text-center pb-2 border-b border-slate-100">
          {WEEKDAYS.map((dayName, idx) => (
            <div
              key={dayName}
              className={`text-xs font-bold ${
                idx === 0 ? "text-rose-500" : idx === 6 ? "text-blue-600" : "text-slate-500"
              }`}
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* 주간 행 */}
        <div className="divide-y divide-slate-100">
          {calendar.weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-cols-7 divide-x divide-slate-100">
              {week.map((cell, cIdx) => {
                if (!cell.isCurrentMonth || cell.day === null) {
                  return <div key={cIdx} className="min-h-[76px] sm:min-h-[96px] bg-slate-50/40" />;
                }

                const isSelected = cell.day === selectedDay;
                const isToday = isThisMonth && cell.day === today.getDate();

                return (
                  <button
                    key={cell.day}
                    type="button"
                    onClick={() => setSelectedDay(cell.day!)}
                    className={`min-h-[76px] sm:min-h-[96px] p-1 sm:p-2 text-left flex flex-col justify-between transition cursor-pointer ${
                      isSelected
                        ? "bg-slate-900/[0.05] ring-2 ring-inset ring-slate-900"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold num-tabular ${
                          isToday
                            ? "bg-slate-900 text-white"
                            : cell.weekday === 0
                              ? "text-rose-500"
                              : cell.weekday === 6
                                ? "text-blue-600"
                                : "text-slate-800"
                        }`}
                      >
                        {cell.day}
                      </span>
                      {cell.incomeTotal > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="수입 있음" />
                      )}
                    </div>

                    <div className="space-y-0.5 w-full num-tabular">
                      {cell.fixedExpense > 0 && (
                        <div className="text-[10px] sm:text-[11px] leading-tight text-amber-700 truncate">
                          <span className="hidden sm:inline">고 </span>
                          <span className="sm:hidden">고</span>
                          {formatCompactMoney(cell.fixedExpense)}
                        </div>
                      )}
                      {cell.variableExpense > 0 && (
                        <div className="text-[10px] sm:text-[11px] leading-tight text-blue-700 truncate">
                          <span className="hidden sm:inline">변 </span>
                          <span className="sm:hidden">변</span>
                          {formatCompactMoney(cell.variableExpense)}
                        </div>
                      )}
                      {cell.expenseTotal > 0 && (
                        <div className="text-[10px] sm:text-[11px] leading-tight font-bold text-slate-900 truncate pt-0.5 border-t border-slate-100">
                          <span className="hidden sm:inline">합 </span>
                          {formatCompactMoney(cell.expenseTotal)}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* 선택 날짜 상세 패널 */}
      <div className="lg:col-span-4 surface-card p-5 flex flex-col">
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
          <div>
            <p className="text-xs font-semibold text-slate-400">선택한 날짜 상세 내역</p>
            <h4 className="text-base font-bold text-slate-900 num-tabular">
              {year}년 {month}월 {selectedDay}일 (
              {WEEKDAYS[new Date(year, month - 1, selectedDay).getDay()]})
            </h4>
          </div>
          <button
            type="button"
            onClick={() => onAddAtDate(selectedDay)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 active:scale-95 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>추가</span>
          </button>
        </div>

        {selectedCell && (
          <div className="grid grid-cols-2 gap-2 py-3.5 border-b border-slate-100 text-xs num-tabular">
            <div className="rounded-xl bg-amber-50/70 px-3 py-2">
              <span className="text-amber-700 font-medium block">고정지출</span>
              <span className="font-bold text-amber-900">{formatKRW(selectedCell.fixedExpense)}</span>
            </div>
            <div className="rounded-xl bg-blue-50/70 px-3 py-2">
              <span className="text-blue-700 font-medium block">변동지출</span>
              <span className="font-bold text-blue-900">
                {formatKRW(selectedCell.variableExpense)}
              </span>
            </div>
            <div className="rounded-xl bg-slate-100 px-3 py-2">
              <span className="text-slate-600 font-medium block">일 지출 합계</span>
              <span className="font-bold text-slate-900">{formatKRW(selectedCell.expenseTotal)}</span>
            </div>
            <div className="rounded-xl bg-emerald-50/70 px-3 py-2">
              <span className="text-emerald-700 font-medium block">일 수입 합계</span>
              <span className="font-bold text-emerald-900">
                {formatKRW(selectedCell.incomeTotal)}
              </span>
            </div>
          </div>
        )}

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto max-h-[380px]">
          {!selectedCell || selectedCell.transactions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              이 날짜에는 수입/지출 내역이 없습니다.
            </div>
          ) : (
            selectedCell.transactions.map((tx) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onEditTransaction(tx)}
                className="w-full text-left p-3 rounded-xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    {tx.type === "income" ? (
                      <span className="text-emerald-600">수입</span>
                    ) : (
                      <span
                        className={
                          tx.expenseKind === "fixed" ? "text-amber-600" : "text-blue-600"
                        }
                      >
                        {tx.expenseKind === "fixed" ? "고정지출" : "변동지출"}
                      </span>
                    )}
                    {tx.paymentMethod && (
                      <span className="text-slate-400">· {tx.paymentMethod}</span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{tx.memo}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {tx.majorCategory} &gt; {tx.minorCategory}
                  </p>
                </div>
                <span
                  className={`text-sm font-bold shrink-0 num-tabular ${
                    tx.type === "income" ? "text-emerald-600" : "text-slate-900"
                  }`}
                >
                  {tx.type === "income" ? "+" : "-"}
                  {formatKRW(tx.amount)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
