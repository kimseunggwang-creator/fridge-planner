import { NextResponse } from "next/server";
import { checkLogin, fromSupabase, loadAccounts, loginBlocked, loginResponse, recordLoginFail } from "@/lib/auth";
import { signIn, SupaError, supabaseConfigured } from "@/lib/supabase";

export async function POST(req: Request) {
  if (loadAccounts().length === 0 && !supabaseConfigured()) {
    return NextResponse.json(
      { error: "서버에 로그인 계정이 설정되지 않았어요. .env.local에 APP_USER_1 또는 SUPABASE 설정을 추가해 주세요.", code: "NO_ACCOUNTS" },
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
  const id = String(body.id ?? "").trim();
  const password = String(body.password ?? "");

  // ① 관리자가 등록한 계정
  const envUser = checkLogin(id, password);
  if (envUser) return loginResponse(req, envUser);

  // ② 회원가입한 계정
  if (supabaseConfigured() && id.includes("@") && password) {
    try {
      const u = await signIn(id.toLowerCase(), password);
      return loginResponse(req, fromSupabase(u));
    } catch (e) {
      if (e instanceof SupaError && e.code === "email_not_confirmed") {
        return NextResponse.json({ error: e.message, code: "EMAIL_NOT_CONFIRMED" }, { status: 403 });
      }
      if (!(e instanceof SupaError) || e.code !== "invalid_credentials") {
        const msg = e instanceof SupaError ? e.message : "로그인 중 오류가 났어요.";
        return NextResponse.json({ error: msg, code: e instanceof SupaError ? e.code : "UNKNOWN" }, { status: 502 });
      }
    }
  }

  recordLoginFail(req);
  return NextResponse.json({ error: "아이디 또는 비밀번호가 맞지 않아요.", code: "LOGIN_FAILED" }, { status: 401 });
}
