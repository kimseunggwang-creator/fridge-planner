import { NextResponse } from "next/server";
import {
  checkLogin,
  clearLoginFails,
  createSessionToken,
  loadAccounts,
  loginBlocked,
  recordLoginFail,
  sessionCookie,
} from "@/lib/auth";

export async function POST(req: Request) {
  if (loadAccounts().length === 0) {
    return NextResponse.json(
      { error: "서버에 로그인 계정이 설정되지 않았어요. .env.local에 APP_USER_1을 추가해 주세요.", code: "NO_ACCOUNTS" },
      { status: 503 }
    );
  }
  const wait = loginBlocked(req);
  if (wait > 0) {
    return NextResponse.json(
      { error: `로그인을 너무 많이 틀렸어요. ${Math.ceil(wait / 60)}분 뒤에 다시 시도해 주세요.`, code: "LOGIN_LOCKED" },
      { status: 429 }
    );
  }

  let body: { id?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  const user = checkLogin(String(body.id ?? ""), String(body.password ?? ""));
  if (!user) {
    recordLoginFail(req);
    return NextResponse.json({ error: "아이디 또는 비밀번호가 맞지 않아요.", code: "LOGIN_FAILED" }, { status: 401 });
  }
  clearLoginFails(req);
  console.log(`[AUTH] 로그인: ${user.name}`);
  const res = NextResponse.json({ user });
  res.headers.set("Set-Cookie", sessionCookie(req, createSessionToken(user)));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
