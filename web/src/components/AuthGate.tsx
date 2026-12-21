import { useState } from "react";
import { KeyRound, Lock, ShieldCheck, ArrowRight } from "lucide-react";
import { loginWithPassword, setupPassword, type AuthState } from "@/api/client";

interface AuthGateProps {
  authState: AuthState;
  onAuthenticated: () => void;
}

export function AuthGate({ authState, onAuthenticated }: AuthGateProps) {
  const isSetup = authState.mode === "setup_required";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.trim().length < 4) {
        setError("비밀번호는 4자 이상으로 입력해 주세요.");
        return;
      }
      if (password !== confirmPassword) {
        setError("입력한 두 비밀번호가 일치하지 않습니다.");
        return;
      }
    } else if (!password) {
      setError("비밀번호를 입력해 주세요.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await setupPassword(password);
      } else {
        await loginWithPassword(password);
      }
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "인증에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-[radial-gradient(circle_at_top,#e8e6dd_0%,#f5f4ef_55%)]">
      <div className="w-full max-w-md surface-card p-7 sm:p-9 animate-fade-in-up">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
            {isSetup ? <ShieldCheck className="w-5 h-5 text-emerald-400" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-slate-500">
              Private Personal Ledger
            </p>
            <h1 className="text-xl font-bold text-slate-900">지민 가계부</h1>
          </div>
        </div>

        <div className="mb-6">
          <h2 className="text-lg font-semibold text-slate-900">
            {isSetup ? "초기 잠금 비밀번호 설정" : "잠금 해제"}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            {isSetup
              ? "외부 접속으로부터 내 가계부 데이터를 보호하기 위해 개인 비밀번호를 1회 설정합니다. 설정 후 Windows Chrome·iPhone·iPad·macOS 앱에서 동일하게 사용할 수 있습니다."
              : "Windows Chrome·iPhone·iPad·macOS 앱이 공유하는 개인 가계부에 접근하려면 비밀번호를 입력해 주세요."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="ledger-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {isSetup ? "새 잠금 비밀번호 (4자 이상)" : "잠금 비밀번호"}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="ledger-password"
                type="password"
                autoComplete={isSetup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? "사용할 비밀번호 입력" : "비밀번호 입력"}
                className="w-full pl-10 pr-4 py-3 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
                autoFocus
              />
            </div>
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="ledger-password-confirm"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                비밀번호 확인
              </label>
              <input
                id="ledger-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="비밀번호 다시 입력"
                className="w-full px-4 py-3 text-base rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 transition cursor-pointer"
          >
            <span>{submitting ? "확인 중..." : isSetup ? "비밀번호 설정하고 시작하기" : "가계부 열기"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-5 text-xs text-center text-slate-400">
          로그인 상태는 안전하게 암호화된 세션 쿠키로 30일간 유지됩니다.
        </p>
      </div>
    </div>
  );
}
