"use client";

import { useMemo } from "react";
import { calculateMonthlySummary, formatKRW } from "@/domain/ledger-logic";
import type { SummaryBreakdownItem, Transaction } from "@/domain/types";

interface SummaryViewProps {
  year: number;
  month: number;
  transactions: Transaction[];
}

function BreakdownSection({
  title,
  subtitle,
  items,
  barColor,
  emptyMessage,
}: {
  title: string;
  subtitle: string;
  items: SummaryBreakdownItem[];
  barColor: string;
  emptyMessage: string;
}) {
  return (
    <div className="surface-card p-5">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-400 py-6 text-center">{emptyMessage}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.round(item.ratio * 1000) / 10;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="font-semibold text-slate-800 truncate">{item.label}</span>
                    <span className="text-slate-400 shrink-0 num-tabular">({item.count}건)</span>
                  </div>
                  <div className="shrink-0 text-right num-tabular">
                    <span className="font-bold text-slate-900">{formatKRW(item.amount)}</span>
                    <span className="ml-1.5 text-[11px] text-slate-400">{pct}%</span>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.max(pct, 2)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SummaryView({ year, month, transactions }: SummaryViewProps) {
  const summary = useMemo(
    () => calculateMonthlySummary(transactions, year, month),
    [transactions, year, month],
  );

  const fixedRatio =
    summary.expenseTotal > 0
      ? Math.round((summary.fixedExpenseTotal / summary.expenseTotal) * 1000) / 10
      : 0;
  const variableRatio =
    summary.expenseTotal > 0 ? Math.round((100 - fixedRatio) * 10) / 10 : 0;

  return (
    <div className="space-y-4 animate-fade-in-up">
      {/* 월별 결산 요약 헤더 */}
      <div className="surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <p className="text-xs font-semibold text-slate-400">월별 결산 리포트</p>
            <h2 className="text-lg font-extrabold text-slate-900">
              {year}년 {month}월 결산
            </h2>
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-100 text-xs font-semibold text-slate-600 num-tabular">
            총 {summary.transactionCount}건
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
          <div className="rounded-2xl bg-emerald-50/70 p-4">
            <span className="text-xs font-semibold text-emerald-700">총 수입</span>
            <p className="mt-1 text-xl font-extrabold text-emerald-700 num-tabular">
              +{formatKRW(summary.incomeTotal)}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 p-4">
            <span className="text-xs font-semibold text-rose-700">총 지출</span>
            <p className="mt-1 text-xl font-extrabold text-rose-700 num-tabular">
              -{formatKRW(summary.expenseTotal)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-100 p-4">
            <span className="text-xs font-semibold text-slate-600">순수지</span>
            <p
              className={`mt-1 text-xl font-extrabold num-tabular ${
                summary.netBalance >= 0 ? "text-slate-900" : "text-rose-600"
              }`}
            >
              {summary.netBalance > 0 ? "+" : ""}
              {formatKRW(summary.netBalance)}
            </p>
          </div>
        </div>

        {/* 고정 vs 변동 지출 비율 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold num-tabular">
            <span className="text-amber-700">
              고정지출 {formatKRW(summary.fixedExpenseTotal)} ({fixedRatio}%)
            </span>
            <span className="text-blue-700">
              변동지출 {formatKRW(summary.variableExpenseTotal)} ({variableRatio}%)
            </span>
          </div>
          <div className="h-3 rounded-full bg-slate-100 overflow-hidden flex">
            {summary.expenseTotal > 0 ? (
              <>
                <div
                  className="bg-amber-500 h-full transition-all"
                  style={{ width: `${fixedRatio}%` }}
                />
                <div
                  className="bg-blue-500 h-full transition-all"
                  style={{ width: `${variableRatio}%` }}
                />
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* 지출 상세 집계 3종 + 수입 대분류 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <BreakdownSection
          title="지출 대분류별 합계"
          subtitle="금액 내림차순 정렬"
          items={summary.expenseByMajor}
          barColor="bg-slate-900"
          emptyMessage="이번 달 지출 내역이 없습니다."
        />

        <BreakdownSection
          title="지출구분(결제수단)별 합계"
          subtitle="결제수단별 지출 비중"
          items={summary.expenseByPaymentMethod}
          barColor="bg-blue-600"
          emptyMessage="이번 달 결제수단별 지출이 없습니다."
        />

        <BreakdownSection
          title="지출 소분류별 합계 (대분류 > 소분류)"
          subtitle="세부 항목별 지출 내림차순"
          items={summary.expenseByMinor}
          barColor="bg-rose-500"
          emptyMessage="이번 달 소분류 지출 내역이 없습니다."
        />

        <BreakdownSection
          title="수입 대분류별 합계"
          subtitle="수입 항목별 비중"
          items={summary.incomeByMajor}
          barColor="bg-emerald-600"
          emptyMessage="이번 달 수입 내역이 없습니다."
        />
      </div>
    </div>
  );
}
