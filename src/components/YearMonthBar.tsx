"use client";

import { ChevronLeft, ChevronRight, RefreshCw, CalendarDays } from "lucide-react";

interface YearMonthBarProps {
  year: number;
  month: number;
  availableYears: number[];
  onChangeYearMonth: (year: number, month: number) => void;
  onRefresh: () => void;
  refreshing?: boolean;
}

export function YearMonthBar({
  year,
  month,
  availableYears,
  onChangeYearMonth,
  onRefresh,
  refreshing = false,
}: YearMonthBarProps) {
  const yearSet = new Set(availableYears);
  for (let y = year - 2; y <= year + 2; y += 1) {
    yearSet.add(y);
  }
  const sortedYears = Array.from(yearSet).sort((a, b) => b - a);

  function goPrevMonth() {
    if (month === 1) {
      onChangeYearMonth(year - 1, 12);
    } else {
      onChangeYearMonth(year, month - 1);
    }
  }

  function goNextMonth() {
    if (month === 12) {
      onChangeYearMonth(year + 1, 1);
    } else {
      onChangeYearMonth(year, month + 1);
    }
  }

  function goToday() {
    const now = new Date();
    onChangeYearMonth(now.getFullYear(), now.getMonth() + 1);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={goPrevMonth}
          aria-label="이전 달"
          className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95 flex items-center justify-center transition cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 shadow-2xs">
          <select
            aria-label="연도 선택"
            value={year}
            onChange={(e) => onChangeYearMonth(Number(e.target.value), month)}
            className="text-base sm:text-sm font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer num-tabular pr-1"
          >
            {sortedYears.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>

          <span className="text-slate-300">/</span>

          <select
            aria-label="월 선택"
            value={month}
            onChange={(e) => onChangeYearMonth(year, Number(e.target.value))}
            className="text-base sm:text-sm font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer num-tabular pl-1"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                {m}월
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={goNextMonth}
          aria-label="다음 달"
          className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95 flex items-center justify-center transition cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={goToday}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition cursor-pointer"
        >
          <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
          <span>이번 달</span>
        </button>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="새로고침"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 disabled:opacity-60 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">새로고침</span>
        </button>
      </div>
    </div>
  );
}
