import { NextResponse } from "next/server";

// 공개 배포 시 무료 AI 사용량을 지키기 위한 간단한 요청 제한 (IP별, 10분 단위)
// RATE_LIMIT_PER_10MIN 환경변수를 넣었을 때만 켜짐. 개발 중(npm run dev)에는 항상 꺼짐.
// 서버 인스턴스 메모리 기반이라 완벽하지는 않음 (최선의 노력 방식)
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map<string, number[]>();

export function rateLimit(req: Request): NextResponse | null {
  const limit = Number(process.env.RATE_LIMIT_PER_10MIN);
  if (process.env.NODE_ENV !== "production" || !(limit > 0)) return null;

  const ip =
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);

  if (recent.length >= limit) {
    hits.set(ip, recent);
    return NextResponse.json({ error: "요청이 너무 많아요. 몇 분 뒤 다시 시도해 주세요." }, { status: 429 });
  }
  recent.push(now);
  hits.set(ip, recent);

  // 오래된 기록 정리
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  }
  return null;
}
