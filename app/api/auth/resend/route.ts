import { NextResponse } from "next/server";
import { loginBlocked, recordLoginFail } from "@/lib/auth";
import { checkEmail, resendCode, SupaError } from "@/lib/supabase";

// 인증번호 (다시) 보내기: 가입 확인 또는 비밀번호 찾기
export async function POST(req: Request) {
  const wait = loginBlocked(req);
  if (wait > 0) {
    return NextResponse.json({ error: `요청이 너무 많아요. ${Math.ceil(wait / 60)}분 뒤에 다시 시도해 주세요.` }, { status: 429 });
  }
  let body: { email?: string; kind?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const problem = checkEmail(email);
  if (problem) return NextResponse.json({ error: problem, code: "INVALID_INPUT" }, { status: 400 });
  try {
    recordLoginFail(req); // 메일 발송도 횟수 제한에 포함
    await resendCode(email, body.kind === "recovery" ? "recovery" : "signup");
    // 가입 여부와 상관없이 같은 답 (다른 사람의 가입 여부를 알아낼 수 없게)
    return NextResponse.json({ ok: true });
  } catch (e) {
    const err = e instanceof SupaError ? e : new SupaError("UNKNOWN", "메일을 보내지 못했어요.", 500);
    if (err.code === "user_not_found") return NextResponse.json({ ok: true });
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
}
