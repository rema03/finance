"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, CreditCard, FolderTree, Pencil, Plus, Trash2, X } from "lucide-react";
import type { LedgerStore, TransactionType } from "@/domain/types";
import { mutateCategory, mutatePaymentMethod } from "@/lib/client-api";

interface ManagementViewProps {
  store: LedgerStore;
  onStoreUpdated: (store: LedgerStore, message: string) => void;
}

type MigrationModalState =
  | {
      kind: "major";
      type: TransactionType;
      major: string;
      inUseCount: number;
    }
  | {
      kind: "minor";
      type: TransactionType;
      major: string;
      minor: string;
      inUseCount: number;
    }
  | {
      kind: "payment";
      name: string;
      inUseCount: number;
    };

export function ManagementView({ store, onStoreUpdated }: ManagementViewProps) {
  const [catType, setCatType] = useState<TransactionType>("expense");
  const [newMajorName, setNewMajorName] = useState("");
  const [newMajorInitialMinor, setNewMajorInitialMinor] = useState("");
  const [minorInputs, setMinorInputs] = useState<Record<string, string>>({});
  const [newPaymentName, setNewPaymentName] = useState("");
  const [editingTarget, setEditingTarget] = useState<{
    key: string;
    value: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 이관 삭제 모달 상태
  const [migrationModal, setMigrationModal] = useState<MigrationModalState | null>(null);
  const [targetMajor, setTargetMajor] = useState("");
  const [targetMinor, setTargetMinor] = useState("");
  const [targetPayment, setTargetPayment] = useState("");

  const usageCounts = useMemo(() => {
    const majorCounts = new Map<string, number>();
    const minorCounts = new Map<string, number>();
    const paymentCounts = new Map<string, number>();

    for (const tx of store.transactions) {
      const mKey = `${tx.type}:${tx.majorCategory}`;
      majorCounts.set(mKey, (majorCounts.get(mKey) ?? 0) + 1);
      const sKey = `${tx.type}:${tx.majorCategory}::${tx.minorCategory}`;
      minorCounts.set(sKey, (minorCounts.get(sKey) ?? 0) + 1);
      if (tx.type === "expense" && tx.paymentMethod) {
        paymentCounts.set(tx.paymentMethod, (paymentCounts.get(tx.paymentMethod) ?? 0) + 1);
      }
    }
    return { majorCounts, minorCounts, paymentCounts };
  }, [store.transactions]);

  async function runAction(task: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : "작업 처리 중 오류가 발생했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMajor(e: React.FormEvent) {
    e.preventDefault();
    if (!newMajorName.trim()) return;
    await runAction(async () => {
      const res = await mutateCategory({
        action: "add_major",
        type: catType,
        major: newMajorName,
        initialMinor: newMajorInitialMinor || undefined,
      });
      setNewMajorName("");
      setNewMajorInitialMinor("");
      onStoreUpdated(res.store, "새 대분류를 추가했습니다.");
    });
  }

  async function handleAddMinor(major: string) {
    const minorVal = (minorInputs[major] ?? "").trim();
    if (!minorVal) return;
    await runAction(async () => {
      const res = await mutateCategory({
        action: "add_minor",
        type: catType,
        major,
        minor: minorVal,
      });
      setMinorInputs((prev) => ({ ...prev, [major]: "" }));
      onStoreUpdated(res.store, `'${major} > ${minorVal}' 소분류를 추가했습니다.`);
    });
  }

  async function handleSaveRenameMajor(oldMajor: string) {
    if (!editingTarget) return;
    await runAction(async () => {
      const res = await mutateCategory({
        action: "rename_major",
        type: catType,
        oldMajor,
        newMajor: editingTarget.value,
      });
      setEditingTarget(null);
      const extra =
        res.affectedTransactions > 0
          ? ` (연결된 거래 ${res.affectedTransactions}건 일괄 반영)`
          : "";
      onStoreUpdated(res.store, `대분류 이름을 변경했습니다.${extra}`);
    });
  }

  async function handleSaveRenameMinor(major: string, oldMinor: string) {
    if (!editingTarget) return;
    await runAction(async () => {
      const res = await mutateCategory({
        action: "rename_minor",
        type: catType,
        major,
        oldMinor,
        newMinor: editingTarget.value,
      });
      setEditingTarget(null);
      const extra =
        res.affectedTransactions > 0
          ? ` (연결된 거래 ${res.affectedTransactions}건 일괄 반영)`
          : "";
      onStoreUpdated(res.store, `소분류 이름을 변경했습니다.${extra}`);
    });
  }

  function openDeleteMajor(major: string, inUseCount: number) {
    if (inUseCount === 0) {
      void runAction(async () => {
        const res = await mutateCategory({
          action: "delete_major",
          type: catType,
          major,
        });
        onStoreUpdated(res.store, `'${major}' 대분류를 삭제했습니다.`);
      });
      return;
    }

    const candidates = store.categories[catType].filter((g) => g.major !== major);
    const first = candidates[0];
    setTargetMajor(first?.major ?? "");
    setTargetMinor(first?.minors[0] ?? "");
    setMigrationModal({ kind: "major", type: catType, major, inUseCount });
  }

  function openDeleteMinor(major: string, minor: string, inUseCount: number) {
    if (inUseCount === 0) {
      void runAction(async () => {
        const res = await mutateCategory({
          action: "delete_minor",
          type: catType,
          major,
          minor,
        });
        onStoreUpdated(res.store, `'${major} > ${minor}' 소분류를 삭제했습니다.`);
      });
      return;
    }

    const candidates = store.categories[catType]
      .map((g) => ({
        major: g.major,
        minors: g.minors.filter((m) => !(g.major === major && m === minor)),
      }))
      .filter((g) => g.minors.length > 0);
    const first = candidates[0];
    setTargetMajor(first?.major ?? "");
    setTargetMinor(first?.minors[0] ?? "");
    setMigrationModal({ kind: "minor", type: catType, major, minor, inUseCount });
  }

  async function handleAddPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!newPaymentName.trim()) return;
    await runAction(async () => {
      const res = await mutatePaymentMethod({ action: "add", name: newPaymentName });
      setNewPaymentName("");
      onStoreUpdated(res.store, "새 결제수단을 추가했습니다.");
    });
  }

  async function handleSaveRenamePayment(oldName: string) {
    if (!editingTarget) return;
    await runAction(async () => {
      const res = await mutatePaymentMethod({
        action: "rename",
        oldName,
        newName: editingTarget.value,
      });
      setEditingTarget(null);
      const extra =
        res.affectedTransactions > 0
          ? ` (연결된 거래 ${res.affectedTransactions}건 일괄 반영)`
          : "";
      onStoreUpdated(res.store, `결제수단 이름을 변경했습니다.${extra}`);
    });
  }

  function openDeletePayment(name: string, inUseCount: number) {
    if (inUseCount === 0) {
      void runAction(async () => {
        const res = await mutatePaymentMethod({ action: "delete", name });
        onStoreUpdated(res.store, `'${name}' 결제수단을 삭제했습니다.`);
      });
      return;
    }
    const candidates = store.paymentMethods.filter((m) => m !== name);
    setTargetPayment(candidates[0] ?? "");
    setMigrationModal({ kind: "payment", name, inUseCount });
  }

  async function handleConfirmMigration() {
    if (!migrationModal) return;
    await runAction(async () => {
      if (migrationModal.kind === "major") {
        const res = await mutateCategory({
          action: "delete_major",
          type: migrationModal.type,
          major: migrationModal.major,
          migrateTo: { majorCategory: targetMajor, minorCategory: targetMinor },
        });
        setMigrationModal(null);
        onStoreUpdated(
          res.store,
          `${res.affectedTransactions}건의 거래를 '${targetMajor} > ${targetMinor}'로 이관한 후 삭제했습니다.`,
        );
      } else if (migrationModal.kind === "minor") {
        const res = await mutateCategory({
          action: "delete_minor",
          type: migrationModal.type,
          major: migrationModal.major,
          minor: migrationModal.minor,
          migrateTo: { majorCategory: targetMajor, minorCategory: targetMinor },
        });
        setMigrationModal(null);
        onStoreUpdated(
          res.store,
          `${res.affectedTransactions}건의 거래를 '${targetMajor} > ${targetMinor}'로 이관한 후 삭제했습니다.`,
        );
      } else {
        const res = await mutatePaymentMethod({
          action: "delete",
          name: migrationModal.name,
          migrateTo: targetPayment,
        });
        setMigrationModal(null);
        onStoreUpdated(
          res.store,
          `${res.affectedTransactions}건의 거래를 '${targetPayment}'(으)로 이관한 후 삭제했습니다.`,
        );
      }
    });
  }

  const currentGroups = store.categories[catType];

  const migrationCategoryOptions = useMemo(() => {
    if (!migrationModal || migrationModal.kind === "payment") return [];
    return store.categories[migrationModal.type]
      .map((g) => {
        if (migrationModal.kind === "major" && g.major === migrationModal.major) {
          return { major: g.major, minors: [] };
        }
        if (migrationModal.kind === "minor" && g.major === migrationModal.major) {
          return {
            major: g.major,
            minors: g.minors.filter((m) => m !== migrationModal.minor),
          };
        }
        return g;
      })
      .filter((g) => g.minors.length > 0);
  }, [migrationModal, store.categories]);

  return (
    <div className="space-y-5 animate-fade-in-up">
      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-rose-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 범주 관리 */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <FolderTree className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">범주(카테고리) 관리</h3>
              <p className="text-xs text-slate-500">
                이름 변경 시 기존 거래에 일괄 반영되며, 사용 중인 범주는 안전 이관 후 삭제됩니다.
              </p>
            </div>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setCatType("expense")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                catType === "expense" ? "bg-white text-rose-600 shadow-2xs" : "text-slate-500"
              }`}
            >
              지출 범주
            </button>
            <button
              type="button"
              onClick={() => setCatType("income")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                catType === "income" ? "bg-white text-emerald-600 shadow-2xs" : "text-slate-500"
              }`}
            >
              수입 범주
            </button>
          </div>
        </div>

        {/* 대분류 추가 폼 */}
        <form onSubmit={handleAddMajor} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newMajorName}
            onChange={(e) => setNewMajorName(e.target.value)}
            placeholder="새 대분류 이름 (예: 반려동물)"
            className="sm:col-span-5 px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:outline-none focus:bg-white focus:border-slate-900"
          />
          <input
            type="text"
            value={newMajorInitialMinor}
            onChange={(e) => setNewMajorInitialMinor(e.target.value)}
            placeholder="첫 소분류 (비우면 '기타')"
            className="sm:col-span-5 px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:outline-none focus:bg-white focus:border-slate-900"
          />
          <button
            type="submit"
            disabled={busy || !newMajorName.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>대분류 추가</span>
          </button>
        </form>

        {/* 대분류/소분류 카드 그리드 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {currentGroups.map((group) => {
            const majorInUse = usageCounts.majorCounts.get(`${catType}:${group.major}`) ?? 0;
            const majorEditKey = `major:${catType}:${group.major}`;
            const isEditingMajor = editingTarget?.key === majorEditKey;

            return (
              <div
                key={group.major}
                className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  {isEditingMajor ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={editingTarget.value}
                        onChange={(e) =>
                          setEditingTarget({ key: majorEditKey, value: e.target.value })
                        }
                        className="flex-1 px-2.5 py-1 text-base sm:text-sm rounded-lg border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRenameMajor(group.major)}
                        className="p-1.5 rounded-lg bg-slate-900 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTarget(null)}
                        className="p-1.5 rounded-lg bg-slate-200 text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0">
                        <h4 className="font-bold text-sm text-slate-900 truncate">{group.major}</h4>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-500 num-tabular">
                          {majorInUse}건
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTarget({ key: majorEditKey, value: group.major })
                          }
                          aria-label={`${group.major} 이름 변경`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteMajor(group.major, majorInUse)}
                          aria-label={`${group.major} 삭제`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* 소분류 목록 */}
                <div className="flex flex-wrap gap-1.5">
                  {group.minors.map((minor) => {
                    const minorInUse =
                      usageCounts.minorCounts.get(`${catType}:${group.major}::${minor}`) ?? 0;
                    const minorEditKey = `minor:${catType}:${group.major}:${minor}`;
                    const isEditingMinor = editingTarget?.key === minorEditKey;

                    if (isEditingMinor) {
                      return (
                        <div key={minor} className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-xl px-2 py-1">
                          <input
                            type="text"
                            value={editingTarget.value}
                            onChange={(e) =>
                              setEditingTarget({ key: minorEditKey, value: e.target.value })
                            }
                            className="w-24 text-sm focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRenameMinor(group.major, minor)}
                            className="text-emerald-600 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTarget(null)}
                            className="text-slate-400 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={minor}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs text-slate-700"
                      >
                        <span className="font-medium">{minor}</span>
                        {minorInUse > 0 && (
                          <span className="text-[10px] text-slate-400 num-tabular">
                            {minorInUse}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingTarget({ key: minorEditKey, value: minor })}
                          aria-label={`${minor} 수정`}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteMinor(group.major, minor, minorInUse)}
                          aria-label={`${minor} 삭제`}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* 소분류 추가 */}
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={minorInputs[group.major] ?? ""}
                    onChange={(e) =>
                      setMinorInputs((prev) => ({ ...prev, [group.major]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddMinor(group.major);
                      }
                    }}
                    placeholder="소분류 추가..."
                    className="flex-1 px-3 py-1.5 text-base sm:text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddMinor(group.major)}
                    disabled={busy || !(minorInputs[group.major] ?? "").trim()}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    추가
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 결제수단(지출구분) 관리 */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
            <CreditCard className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-bold text-slate-900">결제수단(지출구분) 관리</h3>
            <p className="text-xs text-slate-500">
              결제수단을 자유롭게 추가·이름 변경·이관 삭제할 수 있습니다.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddPayment} className="flex items-center gap-2">
          <input
            type="text"
            value={newPaymentName}
            onChange={(e) => setNewPaymentName(e.target.value)}
            placeholder="새 결제수단 이름 (예: 애플페이, 지역화폐)"
            className="flex-1 px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:outline-none focus:bg-white focus:border-slate-900"
          />
          <button
            type="submit"
            disabled={busy || !newPaymentName.trim()}
            className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>추가</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {store.paymentMethods.map((method) => {
            const inUse = usageCounts.paymentCounts.get(method) ?? 0;
            const editKey = `payment:${method}`;
            const isEditing = editingTarget?.key === editKey;

            if (isEditing) {
              return (
                <div
                  key={method}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white"
                >
                  <input
                    type="text"
                    value={editingTarget.value}
                    onChange={(e) => setEditingTarget({ key: editKey, value: e.target.value })}
                    className="w-28 text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveRenamePayment(method)}
                    className="text-emerald-600 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTarget(null)}
                    className="text-slate-400 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={method}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-800"
              >
                <span className="font-semibold">{method}</span>
                <span className="text-xs text-slate-400 num-tabular">{inUse}건</span>
                <button
                  type="button"
                  onClick={() => setEditingTarget({ key: editKey, value: method })}
                  aria-label={`${method} 이름 변경`}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openDeletePayment(method, inUse)}
                  aria-label={`${method} 삭제`}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 사용 중인 항목 이관 삭제 모달 */}
      {migrationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMigrationModal(null);
          }}
        >
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-fade-in-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">사용 중인 항목 이관 후 삭제</h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {migrationModal.kind === "payment"
                    ? `'${migrationModal.name}' 결제수단은 현재 ${migrationModal.inUseCount}건의 거래에서 사용 중입니다. 삭제하기 전에 기존 거래를 옮길 결제수단을 선택해 주세요.`
                    : migrationModal.kind === "major"
                      ? `'${migrationModal.major}' 대분류는 현재 ${migrationModal.inUseCount}건의 거래에서 사용 중입니다. 기존 거래를 옮길 범주를 선택해 주세요.`
                      : `'${migrationModal.major} > ${migrationModal.minor}' 소분류는 현재 ${migrationModal.inUseCount}건의 거래에서 사용 중입니다. 기존 거래를 옮길 범주를 선택해 주세요.`}
                </p>
              </div>
            </div>

            {migrationModal.kind === "payment" ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  이관 대상 결제수단
                </label>
                <select
                  value={targetPayment}
                  onChange={(e) => setTargetPayment(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50"
                >
                  {store.paymentMethods
                    .filter((m) => m !== migrationModal.name)
                    .map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    이관 대상 대분류
                  </label>
                  <select
                    value={targetMajor}
                    onChange={(e) => {
                      const nextMajor = e.target.value;
                      setTargetMajor(nextMajor);
                      const grp = migrationCategoryOptions.find((g) => g.major === nextMajor);
                      setTargetMinor(grp?.minors[0] ?? "");
                    }}
                    className="w-full px-3 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {migrationCategoryOptions.map((g) => (
                      <option key={g.major} value={g.major}>
                        {g.major}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    이관 대상 소분류
                  </label>
                  <select
                    value={targetMinor}
                    onChange={(e) => setTargetMinor(e.target.value)}
                    className="w-full px-3 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {(
                      migrationCategoryOptions.find((g) => g.major === targetMajor)?.minors ?? []
                    ).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMigrationModal(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmMigration()}
                disabled={busy}
                className="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                이관 후 삭제 실행
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
