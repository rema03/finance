import { useRef, useState } from "react";
import { Download, KeyRound, LogOut, Smartphone, Upload } from "lucide-react";
import type { LedgerStore } from "@/domain/types";
import {
  changePassword,
  getBackupDownloadUrl,
  importBackupJson,
  logoutSession,
  type AuthState,
} from "@/api/client";

interface SettingsBackupViewProps {
  store: LedgerStore;
  authMode: AuthState["mode"];
  onStoreUpdated: (store: LedgerStore, message: string) => void;
  onLoggedOut: () => void;
}

export function SettingsBackupView({
  store,
  authMode,
  onStoreUpdated,
  onLoggedOut,
}: SettingsBackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleFileImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setMessage(null);
    setImporting(true);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const res = await importBackupJson(parsed);
      onStoreUpdated(
        res.store,
        res.backupCreated
          ? "기존 데이터를 백업한 뒤 JSON 가계부 복원을 완료했습니다."
          : "JSON 가계부 가져오기를 완료했습니다.",
      );
      setMessage({ type: "ok", text: "JSON 복원이 안전하게 완료되었습니다." });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "JSON 파일을 가져오지 못했습니다.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    if (newPassword.trim().length < 4) {
      setMessage({ type: "err", text: "새 비밀번호는 4자 이상이어야 합니다." });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setMessage({ type: "err", text: "새 비밀번호 확인이 일치하지 않습니다." });
      return;
    }

    setPwBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setMessage({ type: "ok", text: "잠금 비밀번호를 변경했습니다." });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "비밀번호 변경에 실패했습니다.",
      });
    } finally {
      setPwBusy(false);
    }
  }

  async function handleLogout() {
    await logoutSession();
    onLoggedOut();
  }

  return (
    <div className="space-y-4 animate-fade-in-up">
      {message && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm border ${
            message.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* 데이터 백업 및 복원 */}
      <div className="surface-card p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">데이터 백업 및 복원</h3>
          <p className="text-xs text-slate-500 mt-1">
            현재 총 <span className="font-bold text-slate-800 num-tabular">{store.transactions.length}건</span>의
            거래가 서버 SQLite 데이터베이스에 안전하게 보관되고 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <a
            href={getBackupDownloadUrl()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition"
          >
            <Download className="w-4 h-4" />
            <span>JSON 백업 파일 다운로드</span>
          </a>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? "복원 중..." : "JSON 파일에서 복원"}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileImport}
            className="hidden"
          />
        </div>
        <p className="text-[11px] text-slate-400">
          복원 실행 전 현재 데이터는 서버의 <code>backups/</code> 폴더에 자동으로 먼저 백업됩니다.
        </p>
      </div>

      {/* 보안 및 비밀번호 관리 */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">잠금 및 보안</h3>
              <p className="text-xs text-slate-500">
                {authMode === "env"
                  ? "서버 환경변수(APP_PASSWORD)로 잠금 비밀번호가 관리되고 있습니다."
                  : "웹에서 설정한 개인 잠금 비밀번호를 사용 중입니다."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>잠금(로그아웃)</span>
          </button>
        </div>

        {authMode === "file" && (
          <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="현재 비밀번호"
              className="px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="새 비밀번호 (4자 이상)"
              className="px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70"
            />
            <input
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="새 비밀번호 확인"
              className="px-3.5 py-2.5 text-base sm:text-sm rounded-xl border border-slate-200 bg-slate-50/70"
            />
            <button
              type="submit"
              disabled={pwBusy}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {pwBusy ? "변경 중..." : "비밀번호 변경"}
            </button>
          </form>
        )}
      </div>

      {/* 아이폰 / 아이패드 / 맥 앱처럼 쓰기 가이드 */}
      <div className="surface-card p-5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-slate-700" />
          <h3 className="text-sm font-bold text-slate-900">기기별 앱 사용 가이드</h3>
        </div>
        <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4 leading-relaxed">
          <li>
            <strong>iPhone / iPad (Safari)</strong>: <strong>공유 버튼(□↑)</strong> →{" "}
            <strong>“홈 화면에 추가”</strong>를 누르면 전체 화면 웹앱으로 실행됩니다.
          </li>
          <li>
            <strong>Windows (Chrome)</strong>: 주소창 우측 <strong>앱 설치</strong> 아이콘을
            누르면 독립 창으로 바로 실행할 수 있습니다.
          </li>
          <li>
            <strong>Mac</strong>: 전용 macOS 네이티브 앱(<code>JiminFinance.app</code>)에 서버 주소와
            동일한 비밀번호를 입력해 연결할 수 있습니다.
          </li>
        </ul>
      </div>
    </div>
  );
}
