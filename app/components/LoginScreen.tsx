"use client";

import { useState } from "react";
import { login, type User } from "@/lib/account";
import { loadLastId, saveLastId } from "@/lib/storage";

// 로그인 화면 (회원가입 없음: 서버에 등록된 계정만 로그인 가능)
export default function LoginScreen({
  onLogin,
  notice,
  accountsConfigured,
}: {
  onLogin: (u: User) => void;
  notice?: string | null;
  accountsConfigured: boolean;
}) {
  const [id, setId] = useState(() => loadLastId());
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(() => Boolean(loadLastId()));
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!id.trim() || !password) {
      setError("아이디와 비밀번호를 입력해 주세요.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const user = await login(id, password);
      saveLastId(remember ? id.trim() : null);
      onLogin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인하지 못했어요.");
      setLoading(false);
    }
  }

  return (
    <div className="screen-enter flex min-h-[100dvh] flex-col justify-center px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.6rem] bg-green-600 text-4xl shadow-lg shadow-green-600/30">
            🧾
          </div>
          <h1 className="mt-4 text-2xl font-bold">냉장고 플래너</h1>
          <p className="mt-1 text-sm text-gray-500">영수증 한 장으로 식단과 가계부를</p>
        </div>

        {notice && <p className="mb-4 rounded-xl bg-yellow-50 p-3 text-center text-sm text-yellow-800">{notice}</p>}
        {!accountsConfigured && (
          <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            서버에 로그인 계정이 아직 없어요. .env.local에 APP_USER_1=아이디|비밀번호|이름 줄을 추가하고 서버를 다시 켜 주세요.
          </p>
        )}

        <form onSubmit={submit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-gray-500">아이디 (이메일)</span>
            <input
              value={id}
              onChange={(e) => setId(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="이메일 주소"
              className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3.5 outline-none focus:border-green-500"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-gray-500">비밀번호</span>
            <div className="flex items-center rounded-2xl border border-gray-200 bg-white focus-within:border-green-500">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="비밀번호"
                className="min-w-0 flex-1 rounded-2xl bg-transparent px-4 py-3.5 outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="px-4 text-sm text-gray-500"
                aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 보기"}
              >
                {showPw ? "숨기기" : "보기"}
              </button>
            </div>
            <span className="mt-1 block text-xs text-gray-400">
              아이폰은 가려진 칸에서 한글 자판이 안 나와요. 한글이 들어간 비밀번호는 ‘보기’를 누르고 입력하세요.
            </span>
          </label>

          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 accent-green-600"
            />
            아이디 저장
          </label>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white shadow-md shadow-green-600/20 disabled:bg-gray-300"
          >
            {loading ? "로그인 중…" : "로그인"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs leading-relaxed text-gray-400">
          회원가입 없이, 미리 등록된 계정으로만 로그인할 수 있어요.
          <br />
          계정마다 식단·가계부가 따로 저장돼요.
        </p>
      </div>
    </div>
  );
}
