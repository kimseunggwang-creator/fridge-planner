import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";

// 부적절한 AI 답변 신고: 서버 기록(터미널·Vercel 로그)에 남김. 사진이나 개인정보는 받지 않음
const REASONS = ["allergy", "unsafe", "wrong", "other"] as const;

export async function POST(req: Request) {
  const user = requireUser(req);
  if (user instanceof Response) return user;
  let body: { reason?: string; detail?: string; target?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const reason = REASONS.includes(body.reason as (typeof REASONS)[number]) ? body.reason : "other";
  const entry = {
    at: new Date().toISOString(),
    user: user.uid,
    reason,
    target: String(body.target ?? "").slice(0, 80),
    detail: String(body.detail ?? "").slice(0, 300),
  };
  console.log(`[REPORT] ${JSON.stringify(entry)}`);
  return NextResponse.json({ ok: true });
}
