"use client";

import { useEffect, useState } from "react";
import { AuthError, login, resend, signup, verify, type User } from "@/lib/account";
import { loadLastId, saveLastId } from "@/lib/storage";
import ConsentChecks, { NO_CHECKS, requiredOk, type Checks } from "./ConsentChecks";
import PrivacySheet from "./PrivacySheet";

type Mode = "login" | "signup" | "verify" | "reset";
type Kind = "signup" | "recovery";

// 로그인 · 회원가입(이메일 인증번호) · 비밀번호 찾기
export default function LoginScreen({
  onLogin,
  notice,
  accountsConfigured,
  signupEnabled,
}: {
  onLogin: (u: User, consent?: Checks) => void;
  notice?: string | null;
  accountsConfigured: boolean;
  signupEnabled: boolean;
}) {
  const [mode, setMode] = useState<Mode>("login");
  const [kind, setKind] = useState<Kind>("signup");
  const [email, setEmail] = useState(() => loadLastId());
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(() => Boolean(loadLastId()));
  const [showPw, setShowPw] = useState(false);
  const [checks, setChecks] = useState<Checks>(NO_CHECKS);
  const [pendingConsent, setPendingConsent] = useState<Checks | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function go(m: Mode) {
    setMode(m);
    setError(null);
    setInfo(null);
    setCode("");
    setPassword("");
    setPassword2("");
    window.scrollTo({ top: 0 });
  }

  async function run(task: () => Promise<void>) {
    setLoading(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했어요.");
    } finally {
      setLoading(false);
    }
  }

  const pwProblem = (pw: string) =>
    pw.length < 8 ? "8자 이상" : !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? "영문과 숫자를 함께" : null;

  function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setError("아이디와 비밀번호를 입력해 주세요.");
    void run(async () => {
      try {
        const u = await login(email, password);
        saveLastId(remember ? email.trim() : null);
        onLogin(u);
      } catch (err) {
        if (err instanceof AuthError && err.code === "EMAIL_NOT_CONFIRMED") {
          // 가입은 했지만 인증을 안 마친 경우 → 인증번호 입력으로
          setKind("signup");
          setMode("verify");
          setInfo("이메일 인증을 아직 마치지 않았어요. 메일로 받은 인증번호를 입력하거나, 아래에서 다시 받으세요.");
          return;
        }
        throw err;
      }
    });
  }

  function submitSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("이름(닉네임)을 입력해 주세요.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("이메일 주소를 정확히 입력해 주세요.");
    const p = pwProblem(password);
    if (p) return setError(`비밀번호는 ${p} 넣어 주세요.`);
    if (password !== password2) return setError("비밀번호 확인이 일치하지 않아요.");
    if (!requiredOk(checks)) return setError("필수 항목에 모두 동의해 주세요.");
    void run(async () => {
      const r = await signup(email.trim(), password, name.trim(), checks);
      if (!r.needVerify && r.user) return onLogin(r.user, checks);
      setPendingConsent(checks);
      setKind("signup");
      setMode("verify");
      setCode("");
      setCooldown(60);
      setInfo(`${email.trim()}(으)로 인증번호를 보냈어요. 메일이 안 보이면 스팸함도 확인해 주세요.`);
    });
  }

  function submitReset(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("가입한 이메일 주소를 입력해 주세요.");
    void run(async () => {
      await resend(email.trim(), "recovery");
      setKind("recovery");
      setMode("verify");
      setCode("");
      setPassword("");
      setPassword2("");
      setCooldown(60);
      setInfo(`가입된 이메일이면 ${email.trim()}(으)로 인증번호를 보냈어요.`);
    });
  }

  function submitVerify(e: React.FormEvent) {
    e.preventDefault();
    const c = code.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(c)) return setError("메일로 받은 숫자 인증번호를 입력해 주세요.");
    if (kind === "recovery") {
      const p = pwProblem(password);
      if (p) return setError(`새 비밀번호는 ${p} 넣어 주세요.`);
      if (password !== password2) return setError("새 비밀번호 확인이 일치하지 않아요.");
    }
    void run(async () => {
      const u = await verify(email.trim(), c, kind, kind === "recovery" ? password : undefined);
      saveLastId(remember ? email.trim() : null);
      onLogin(u, kind === "signup" ? pendingConsent ?? undefined : undefined);
    });
  }

  function resendCode() {
    void run(async () => {
      await resend(email.trim(), kind);
      setCooldown(60);
      setInfo("인증번호를 다시 보냈어요. 가장 최근에 받은 번호를 입력해 주세요.");
    });
  }

  const input = "w-full rounded-2xl border border-gray-200 bg-white px-4 py-3.5 outline-none focus:border-green-500";
  const pwToggle = (
    <button type="button" onClick={() => setShowPw(!showPw)} className="px-4 text-sm text-gray-500">
      {showPw ? "숨기기" : "보기"}
    </button>
  );

  return (
    <div className="screen-enter flex min-h-[100dvh] flex-col justify-center px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-7 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.6rem] bg-green-600 text-4xl shadow-lg shadow-green-600/30">
            🧾
          </div>
          <h1 className="mt-4 text-2xl font-bold">
            {mode === "login" ? "냉장고 플래너" : mode === "signup" ? "회원가입" : mode === "reset" ? "비밀번호 찾기" : "이메일 인증"}
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            {mode === "login"
              ? "영수증 한 장으로 식단과 가계부를"
              : mode === "signup"
                ? "이메일 인증번호로 가입해요"
                : mode === "reset"
                  ? "가입한 이메일로 인증번호를 보내드려요"
                  : email}
          </p>
        </div>

        {notice && mode === "login" && <p className="mb-4 rounded-xl bg-yellow-50 p-3 text-center text-sm text-yellow-800">{notice}</p>}
        {!accountsConfigured && mode === "login" && (
          <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            서버에 로그인 계정이 아직 없어요. .env.local에 APP_USER_1 또는 SUPABASE 설정을 추가하고 서버를 다시 켜 주세요.
          </p>
        )}
        {info && <p className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{info}</p>}

        {mode === "login" && (
          <form onSubmit={submitLogin} className="space-y-3">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="아이디 (이메일)"
              aria-label="아이디 (이메일)"
              className={input}
            />
            <div className="flex items-center rounded-2xl border border-gray-200 bg-white focus-within:border-green-500">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="비밀번호"
                aria-label="비밀번호"
                className="min-w-0 flex-1 rounded-2xl bg-transparent px-4 py-3.5 outline-none"
              />
              {pwToggle}
            </div>
            <p className="text-xs text-gray-400">한글이 들어간 비밀번호는 ‘보기’를 누르고 입력하세요. (아이폰은 가려진 칸에서 한글 자판이 안 나와요)</p>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-green-600" />
              아이디 저장
            </label>
            <ErrorBox error={error} />
            <Submit loading={loading}>로그인</Submit>
            {signupEnabled && (
              <div className="flex justify-center gap-4 pt-2 text-sm text-gray-500">
                <button type="button" onClick={() => go("signup")} className="font-semibold text-green-700">
                  회원가입
                </button>
                <span className="text-gray-300">|</span>
                <button type="button" onClick={() => go("reset")}>
                  비밀번호 찾기
                </button>
              </div>
            )}
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={submitSignup} className="space-y-3">
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} placeholder="이름 (닉네임)" aria-label="이름" autoComplete="nickname" className={input} />
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="이메일 (인증번호를 받을 주소)"
              aria-label="이메일"
              className={input}
            />
            <div className="flex items-center rounded-2xl border border-gray-200 bg-white focus-within:border-green-500">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="비밀번호 (영문+숫자 8자 이상)"
                aria-label="비밀번호"
                className="min-w-0 flex-1 rounded-2xl bg-transparent px-4 py-3.5 outline-none"
              />
              {pwToggle}
            </div>
            <input
              type={showPw ? "text" : "password"}
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              autoComplete="new-password"
              placeholder="비밀번호 확인"
              aria-label="비밀번호 확인"
              className={input}
            />
            <PwHint pw={password} pw2={password2} />
            <div className="pt-2">
              <ConsentChecks value={checks} onChange={setChecks} onShowPolicy={() => setShowPolicy(true)} />
            </div>
            <ErrorBox error={error} />
            <Submit loading={loading} disabled={!requiredOk(checks)}>
              {requiredOk(checks) ? "인증번호 받고 가입하기" : "필수 항목에 동의해 주세요"}
            </Submit>
            <Back onClick={() => go("login")}>이미 계정이 있어요 · 로그인</Back>
          </form>
        )}

        {mode === "reset" && (
          <form onSubmit={submitReset} className="space-y-3">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              placeholder="가입한 이메일"
              aria-label="가입한 이메일"
              className={input}
            />
            <ErrorBox error={error} />
            <Submit loading={loading}>인증번호 받기</Submit>
            <Back onClick={() => go("login")}>로그인으로 돌아가기</Back>
          </form>
        )}

        {mode === "verify" && (
          <form onSubmit={submitVerify} className="space-y-3">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 10))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="인증번호 숫자"
              aria-label="인증번호"
              className={`${input} text-center text-2xl font-bold tracking-[0.3em]`}
            />
            {kind === "recovery" && (
              <>
                <div className="flex items-center rounded-2xl border border-gray-200 bg-white focus-within:border-green-500">
                  <input
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="새 비밀번호 (영문+숫자 8자 이상)"
                    aria-label="새 비밀번호"
                    className="min-w-0 flex-1 rounded-2xl bg-transparent px-4 py-3.5 outline-none"
                  />
                  {pwToggle}
                </div>
                <input
                  type={showPw ? "text" : "password"}
                  value={password2}
                  onChange={(e) => setPassword2(e.target.value)}
                  autoComplete="new-password"
                  placeholder="새 비밀번호 확인"
                  aria-label="새 비밀번호 확인"
                  className={input}
                />
                <PwHint pw={password} pw2={password2} />
              </>
            )}
            <ErrorBox error={error} />
            <Submit loading={loading}>{kind === "recovery" ? "비밀번호 바꾸고 로그인" : "인증하고 시작하기"}</Submit>
            <button
              type="button"
              onClick={resendCode}
              disabled={cooldown > 0 || loading}
              className="w-full py-2 text-sm text-gray-600 underline disabled:text-gray-300 disabled:no-underline"
            >
              {cooldown > 0 ? `인증번호 다시 받기 (${cooldown}초 뒤)` : "인증번호 다시 받기"}
            </button>
            <Back onClick={() => go(kind === "recovery" ? "reset" : "signup")}>이메일 다시 입력</Back>
            <p className="text-center text-xs text-gray-400">인증번호는 1시간 동안 쓸 수 있어요.</p>
          </form>
        )}

        {mode === "login" && (
          <p className="mt-6 text-center text-xs leading-relaxed text-gray-400">계정마다 식단·가계부가 따로 저장돼요.</p>
        )}
      </div>
      {showPolicy && <PrivacySheet onClose={() => setShowPolicy(false)} />}
    </div>
  );
}

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600" role="alert">
      {error}
    </p>
  );
}

function Submit({ loading, disabled, children }: { loading: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white shadow-md shadow-green-600/20 disabled:bg-gray-300 disabled:shadow-none"
    >
      {loading ? "처리 중…" : children}
    </button>
  );
}

function Back({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="w-full py-2 text-sm text-gray-500">
      {children}
    </button>
  );
}

function PwHint({ pw, pw2 }: { pw: string; pw2: string }) {
  if (!pw) return null;
  const ok8 = pw.length >= 8;
  const mix = /[A-Za-z]/.test(pw) && /\d/.test(pw);
  const same = pw2.length > 0 && pw === pw2;
  const item = (on: boolean, t: string) => (
    <span className={on ? "text-green-700" : "text-gray-400"}>
      {on ? "✓" : "·"} {t}
    </span>
  );
  return (
    <p className="flex gap-3 px-1 text-xs">
      {item(ok8, "8자 이상")}
      {item(mix, "영문+숫자")}
      {item(same, "확인 일치")}
    </p>
  );
}
