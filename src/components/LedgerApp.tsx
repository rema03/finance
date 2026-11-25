"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  FolderCog,
  LayoutDashboard,
  Plus,
  Settings,
} from "lucide-react";
import { getAvailableYears } from "@/domain/ledger-logic";
import type { LedgerStore, Transaction, TransactionInput } from "@/domain/types";
import {
  ApiClientError,
  createTransaction,
  deleteTransaction,
  fetchAuthState,
  fetchLedgerStore,
  updateTransaction,
  type AuthState,
} from "@/lib/client-api";
import { AuthGate } from "./AuthGate";
import { CalendarView } from "./CalendarView";
import { DashboardView } from "./DashboardView";
import { ManagementView } from "./ManagementView";
import { SettingsBackupView } from "./SettingsBackupView";
import { SummaryView } from "./SummaryView";
import { TransactionModal } from "./TransactionModal";
import { YearMonthBar } from "./YearMonthBar";

type NavTab = "dashboard" | "calendar" | "summary" | "manage" | "settings";

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "월별 대시보드", shortLabel: "대시보드", icon: LayoutDashboard },
  { id: "calendar", label: "소비달력", shortLabel: "달력", icon: Calendar },
  { id: "summary", label: "월별 결산", shortLabel: "결산", icon: BarChart3 },
  { id: "manage", label: "범주 · 결제수단", shortLabel: "관리", icon: FolderCog },
  { id: "settings", label: "백업 · 설정", shortLabel: "설정", icon: Settings },
];

export function LedgerApp() {
  const now = new Date();
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [store, setStore] = useState<LedgerStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [toast, setToast] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 거래 모달 상태
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [modalDate, setModalDate] = useState({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  }

  const loadApp = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const auth = await fetchAuthState();
      setAuthState(auth);
      if (auth.authenticated) {
        const ledger = await fetchLedgerStore();
        setStore(ledger);
      } else {
        setStore(null);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "데이터를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadApp(false);
  }, [loadApp]);

  const availableYears = useMemo(
    () => (store ? getAvailableYears(store.transactions, year) : [year - 1, year, year + 1]),
    [store, year],
  );

  function openCreateModal(day?: number) {
    const today = new Date();
    const defaultDay =
      day ??
      (year === today.getFullYear() && month === today.getMonth() + 1 ? today.getDate() : 1);
    setModalMode("create");
    setEditingTx(null);
    setModalDate({ year, month, day: defaultDay });
    setModalOpen(true);
  }

  function openEditModal(tx: Transaction) {
    setModalMode("edit");
    setEditingTx(tx);
    setModalDate({ year: tx.year, month: tx.month, day: tx.day });
    setModalOpen(true);
  }

  async function handleSaveTransaction(input: TransactionInput, editingId?: string) {
    try {
      if (editingId) {
        const res = await updateTransaction(editingId, input);
        setStore(res.store);
        setYear(res.transaction.year);
        setMonth(res.transaction.month);
        showToast("거래 내역을 수정했습니다.");
      } else {
        const res = await createTransaction(input);
        setStore(res.store);
        setYear(res.transaction.year);
        setMonth(res.transaction.month);
        showToast("새 거래를 기록했습니다.");
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        void loadApp(false);
      }
      throw err;
    }
  }

  async function handleDeleteTransaction(tx: Transaction) {
    try {
      const res = await deleteTransaction(tx.id);
      setStore(res.store);
      showToast("거래를 삭제했습니다.");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        void loadApp(false);
        return;
      }
      showToast(err instanceof Error ? err.message : "삭제에 실패했습니다.");
    }
  }

  if (loading && !authState) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-500">지민 가계부를 불러오는 중...</p>
        </div>
      </div>
    );
  }

  if (loadError && !store && !authState) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="surface-card p-6 max-w-sm w-full text-center space-y-3">
          <p className="text-sm font-bold text-rose-600">불러오기 오류</p>
          <p className="text-xs text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadApp(false)}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  if (authState && !authState.authenticated) {
    return <AuthGate authState={authState} onAuthenticated={() => void loadApp(false)} />;
  }

  if (!store) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Mac / iPad 가로 사이드바 */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200/80 bg-white/80 backdrop-blur-md p-5 justify-between">
        <div className="space-y-6">
          <div className="px-2">
            <p className="text-[11px] font-bold tracking-widest uppercase text-emerald-700">
              Jimin Ledger
            </p>
            <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">지민 가계부</h1>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 active:scale-[0.99] transition shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>새 거래 기록</span>
          </button>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="px-2 pt-4 border-t border-slate-100 text-[11px] text-slate-400 space-y-1">
          <p className="font-semibold text-slate-500">다기기 실시간 동기화 중</p>
          <p className="num-tabular">누적 거래 {store.transactions.length.toLocaleString("ko-KR")}건</p>
        </div>
      </aside>

      {/* 모바일 상단 헤더 */}
      <header className="md:hidden sticky top-0 z-30 glass-bar border-b border-slate-200/70 px-4 py-3 pt-safe flex items-center justify-between">
        <div>
          <span className="text-[10px] font-bold tracking-wider uppercase text-emerald-700 block leading-none">
            Jimin Ledger
          </span>
          <h1 className="text-base font-extrabold text-slate-900">지민 가계부</h1>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold active:scale-95 transition"
        >
          <Plus className="w-4 h-4" />
          <span>기록</span>
        </button>
      </header>

      {/* 메인 콘텐츠 영역 */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
          {(activeTab === "dashboard" || activeTab === "calendar" || activeTab === "summary") && (
            <YearMonthBar
              year={year}
              month={month}
              availableYears={availableYears}
              onChangeYearMonth={(y, m) => {
                setYear(y);
                setMonth(m);
              }}
              onRefresh={() => {
                void loadApp(true);
                showToast("최신 내역을 불러왔습니다.");
              }}
              refreshing={refreshing}
            />
          )}

          {activeTab === "dashboard" && (
            <DashboardView
              year={year}
              month={month}
              transactions={store.transactions}
              onAddTransaction={() => openCreateModal()}
              onEditTransaction={openEditModal}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {activeTab === "calendar" && (
            <CalendarView
              year={year}
              month={month}
              transactions={store.transactions}
              onAddAtDate={(day) => openCreateModal(day)}
              onEditTransaction={openEditModal}
            />
          )}

          {activeTab === "summary" && (
            <SummaryView year={year} month={month} transactions={store.transactions} />
          )}

          {activeTab === "manage" && (
            <ManagementView
              store={store}
              onStoreUpdated={(nextStore, msg) => {
                setStore(nextStore);
                showToast(msg);
              }}
            />
          )}

          {activeTab === "settings" && authState && (
            <SettingsBackupView
              store={store}
              authMode={authState.mode}
              onStoreUpdated={(nextStore, msg) => {
                setStore(nextStore);
                showToast(msg);
              }}
              onLoggedOut={() => void loadApp(false)}
            />
          )}
        </div>
      </main>

      {/* 모바일 하단 고정 탭바 */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-bar border-t border-slate-200/80 pb-safe">
        <div className="grid grid-cols-5 px-1 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition ${
                  active ? "text-slate-900" : "text-slate-400"
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? "stroke-[2.4]" : ""}`} />
                <span className={`text-[10px] mt-1 ${active ? "font-bold" : "font-medium"}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 거래 입력 / 수정 모달 */}
      <TransactionModal
        open={modalOpen}
        mode={modalMode}
        initialDate={modalDate}
        editingTransaction={editingTx}
        categories={store.categories}
        paymentMethods={store.paymentMethods}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveTransaction}
        onDelete={async (id) => {
          const target = store.transactions.find((t) => t.id === id);
          if (target) await handleDeleteTransaction(target);
        }}
      />

      {/* 토스트 알림 */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-lg animate-fade-in-up">
          {toast}
        </div>
      )}
    </div>
  );
}
