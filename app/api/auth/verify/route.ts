import { NextResponse } from "next/server";
import { fromSupabase, loginBlocked, loginResponse, recordLoginFail } from "@/lib/auth";
import { checkPassword, SupaError, updatePassword, verifyCode } from "@/lib/supabase";

// 이메일로 받은 인증번호 확인
//   kind "signup": 가입 확인 → 바로 로그인
//   kind "recovery": 비밀번호 찾기 → 새 비밀번호로 바꾸고 로그인
export async function POST(req: Request) {
  const wait = loginBlocked(req);
  if (wait > 0) {
    return NextResponse.json({ error: `너무 많이 틀렸어요. ${Math.ceil(wait / 60)}분 뒤에 다시 시도해 주세요.` }, { status: 429 });
  }
  let body: { email?: string; code?: string; kind?: string; newPassword?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const code = String(body.code ?? "").replace(/\s/g, "");
  const kind = body.kind === "recovery" ? "recovery" : "signup";
  if (!/^\d{6,10}$/.test(code)) {
    return NextResponse.json({ error: "메일로 받은 숫자 인증번호를 입력해 주세요.", code: "INVALID_INPUT" }, { status: 400 });
  }
  if (kind === "recovery") {
    const problem = checkPassword(String(body.newPassword ?? ""));
    if (problem) return NextResponse.json({ error: problem, code: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    const s = await verifyCode(email, code, kind);
    if (kind === "recovery") await updatePassword(s.accessToken, String(body.newPassword));
    return loginResponse(req, fromSupabase(s.user));
  } catch (e) {
    const err = e instanceof SupaError ? e : new SupaError("UNKNOWN", "인증 중 오류가 났어요.", 500);
    if (err.code === "otp_expired") recordLoginFail(req);
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
}
