import { NextResponse } from "next/server";
import { getUser, loadAccounts, publicUser } from "@/lib/auth";
import { deleteConfigured, supabaseConfigured } from "@/lib/supabase";

// 지금 로그인한 사용자 (앱을 열 때 확인) + 회원가입 사용 가능 여부
export async function GET(req: Request) {
  const user = getUser(req);
  const res = NextResponse.json({
    user: user ? publicUser(user) : null,
    accountsConfigured: loadAccounts().length > 0 || supabaseConfigured(),
    signupEnabled: supabaseConfigured(),
    deleteEnabled: deleteConfigured(),
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
