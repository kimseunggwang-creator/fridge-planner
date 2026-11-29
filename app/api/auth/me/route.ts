import { NextResponse } from "next/server";
import { getUser, loadAccounts } from "@/lib/auth";

// 지금 로그인한 사용자 (앱을 열 때 확인)
export async function GET(req: Request) {
  const res = NextResponse.json({ user: getUser(req), accountsConfigured: loadAccounts().length > 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
