// 로그인 (브라우저 쪽)
export type User = { uid: string; id: string; name: string };

export async function fetchMe(): Promise<{ user: User | null; accountsConfigured: boolean }> {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  if (!res.ok) throw new Error(`서버 오류 (${res.status})`);
  return res.json();
}

export async function login(id: string, password: string): Promise<User> {
  let res: Response;
  try {
    res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, password }),
    });
  } catch {
    throw new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
  }
  const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string };
  if (!res.ok || !data.user) throw new Error(data.error ?? `로그인하지 못했어요 (${res.status})`);
  return data.user;
}

export async function logout() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // 서버에 못 닿아도 화면에서는 로그아웃
  }
}
