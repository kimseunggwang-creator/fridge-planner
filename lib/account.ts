// 로그인·회원가입 (브라우저 쪽)
export type User = { uid: string; id: string; name: string; provider: "env" | "supabase" };

export type MeInfo = {
  user: User | null;
  accountsConfigured: boolean;
  signupEnabled: boolean;
  deleteEnabled: boolean;
};

export class AuthError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new AuthError("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.", "NETWORK");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw new AuthError(data.error ?? `요청을 처리하지 못했어요 (${res.status})`, data.code);
  return data;
}

export async function fetchMe(): Promise<MeInfo> {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (!res.ok) throw new Error(`서버 오류 (${res.status})`);
  const d = (await res.json()) as Partial<MeInfo>;
  return {
    user: d.user ?? null,
    accountsConfigured: d.accountsConfigured ?? true,
    signupEnabled: Boolean(d.signupEnabled),
    deleteEnabled: Boolean(d.deleteEnabled),
  };
}

export async function login(id: string, password: string): Promise<User> {
  return (await post<{ user: User }>("/api/auth/login", { id, password })).user;
}

export type SignupConsent = { age14: boolean; required: boolean; overseas: boolean; health: boolean };

// 가입 → 보통은 인증번호 입력 단계로 (needVerify), 이메일 인증을 꺼 두었으면 바로 로그인
export async function signup(email: string, password: string, name: string, consent: SignupConsent) {
  return post<{ needVerify: boolean; user?: User }>("/api/auth/signup", { email, password, name, consent });
}

export async function verify(email: string, code: string, kind: "signup" | "recovery", newPassword?: string): Promise<User> {
  return (await post<{ user: User }>("/api/auth/verify", { email, code, kind, newPassword })).user;
}

export async function resend(email: string, kind: "signup" | "recovery") {
  await post("/api/auth/resend", { email, kind });
}

export async function deleteAccount() {
  await post("/api/auth/delete", {});
}

export async function logout() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // 서버에 못 닿아도 화면에서는 로그아웃
  }
}
