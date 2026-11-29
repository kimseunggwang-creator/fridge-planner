import { NextResponse } from "next/server";
import { requireUser, sessionCookie } from "@/lib/auth";
import { deleteUser, SupaError } from "@/lib/supabase";

// 회원 탈퇴: 회원 서버(Supabase)에서 계정을 지우고 로그아웃
export async function POST(req: Request) {
  const user = requireUser(req);
  if (user instanceof Response) return user;
  if (user.provider !== "supabase" || !user.sid) {
    return NextResponse.json({ error: "관리자가 등록한 계정은 앱에서 탈퇴할 수 없어요.", code: "NOT_MEMBER" }, { status: 400 });
  }
  try {
    await deleteUser(user.sid);
  } catch (e) {
    const err = e instanceof SupaError ? e : new SupaError("UNKNOWN", "탈퇴 처리 중 오류가 났어요.", 500);
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  console.log(`[AUTH] 회원 탈퇴: ${user.uid}`);
  const res = NextResponse.json({ ok: true });
  res.headers.set("Set-Cookie", sessionCookie(req, null));
  return res;
}
