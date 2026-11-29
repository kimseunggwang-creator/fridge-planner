import { NextResponse } from "next/server";
import { isEnvAccount, loginBlocked, loginResponse, fromSupabase, recordLoginFail } from "@/lib/auth";
import { checkEmail, checkPassword, signUp, SupaError, supabaseConfigured } from "@/lib/supabase";

// 회원가입: 필수 동의를 확인하고 Supabase에 계정을 만든 뒤, 이메일로 인증번호를 보냄
export async function POST(req: Request) {
  if (!supabaseConfigured()) {
    return NextResponse.json({ error: "회원가입 서버가 아직 설정되지 않았어요.", code: "NOT_CONFIGURED" }, { status: 503 });
  }
  const wait = loginBlocked(req);
  if (wait > 0) {
    return NextResponse.json({ error: `요청이 너무 많아요. ${Math.ceil(wait / 60)}분 뒤에 다시 시도해 주세요.` }, { status: 429 });
  }

  let body: { email?: string; password?: string; name?: string; consent?: { age14?: boolean; required?: boolean; overseas?: boolean } };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const name = String(body.name ?? "").trim().slice(0, 20);
  const c = body.consent ?? {};

  if (!c.age14 || !c.required || !c.overseas) {
    return NextResponse.json({ error: "필수 항목에 모두 동의해야 가입할 수 있어요.", code: "CONSENT_REQUIRED" }, { status: 400 });
  }
  const problem = (!name ? "이름(닉네임)을 입력해 주세요." : null) ?? checkEmail(email) ?? checkPassword(password);
  if (problem) return NextResponse.json({ error: problem, code: "INVALID_INPUT" }, { status: 400 });
  if (isEnvAccount(email)) {
    return NextResponse.json({ error: "이미 등록된 계정이에요. 로그인해 주세요.", code: "user_already_exists" }, { status: 400 });
  }

  try {
    const r = await signUp(email, password, name);
    recordLoginFail(req); // 가입 시도도 횟수에 넣어 메일 폭탄을 막음 (성공적으로 로그인하면 초기화)
    if (r.user) return loginResponse(req, fromSupabase(r.user), { needVerify: false });
    return NextResponse.json({ needVerify: true, email });
  } catch (e) {
    const err = e instanceof SupaError ? e : new SupaError("UNKNOWN", "가입 중 오류가 났어요.", 500);
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
}
