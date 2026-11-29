import { NextResponse } from "next/server";
import { sessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  const res = NextResponse.json({ ok: true });
  res.headers.set("Set-Cookie", sessionCookie(req, null));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
