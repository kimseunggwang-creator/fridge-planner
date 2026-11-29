import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

// 로그인 (서버 전용)
// 회원가입 없이, 서버 환경변수에 등록한 계정으로만 로그인할 수 있음
//   APP_USER_1=아이디|비밀번호|이름
//   APP_USER_2=아이디|비밀번호|이름   (최대 20개)
// 계정 정보는 .env.local(깃허브에 안 올라감)과 Vercel 환경변수에만 둔다.

export type AppUser = { uid: string; id: string; name: string };
type Account = AppUser & { password: string };

const COOKIE = "fp_session";
const SESSION_DAYS = 30;

function sha256(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}

export function normalizeId(id: string): string {
  return String(id ?? "").normalize("NFC").trim().toLowerCase();
}

function normalizePassword(pw: string): string {
  return String(pw ?? "").normalize("NFC").trim();
}

export function loadAccounts(): Account[] {
  const list: Account[] = [];
  for (let n = 1; n <= 20; n++) {
    const raw = process.env[`APP_USER_${n}`];
    if (!raw) continue;
    const [id, password, name] = raw.split("|").map((s) => (s ?? "").normalize("NFC").trim());
    const nid = normalizeId(id ?? "");
    if (!nid || !password) continue;
    if (list.some((a) => a.id === nid)) continue;
    list.push({
      uid: sha256(`uid:${nid}`).toString("hex").slice(0, 12), // 기기 저장소를 사용자별로 나누는 데 쓰는 id
      id: nid,
      name: name || nid.split("@")[0],
      password,
    });
  }
  return list;
}

// 세션 서명 키: AUTH_SECRET → 없으면 GEMINI_API_KEY에서 만든 값 → 둘 다 없으면 서버를 켤 때마다 새로 만듦
let fallbackSecret: Buffer | null = null;
function secret(): Buffer {
  if (process.env.AUTH_SECRET) return sha256(`fp-auth:${process.env.AUTH_SECRET}`);
  if (process.env.GEMINI_API_KEY) return sha256(`fp-session:${process.env.GEMINI_API_KEY}`);
  fallbackSecret ??= randomBytes(32);
  return fallbackSecret;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  // 길이와 상관없이 같은 시간에 비교 (비밀번호 추측 공격 방지)
  return timingSafeEqual(sha256(a), sha256(b));
}

export function checkLogin(id: string, password: string): AppUser | null {
  const nid = normalizeId(id);
  const pw = normalizePassword(password);
  let found: Account | null = null;
  for (const a of loadAccounts()) {
    // 모든 계정을 끝까지 비교해서 응답 시간으로 계정 존재 여부를 알 수 없게 함
    const ok = safeEqual(a.id, nid) && safeEqual(a.password, pw);
    if (ok && !found) found = a;
  }
  return found ? { uid: found.uid, id: found.id, name: found.name } : null;
}

export function createSessionToken(user: AppUser, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: user.uid, e: now + SESSION_DAYS * 86400000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token: string | null | undefined, now = Date.now()): AppUser | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sign(payload), sig)) return null;
  try {
    const { u, e } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { u?: string; e?: number };
    if (!u || !e || e < now) return null;
    // 환경변수에서 지운 계정은 바로 로그아웃 처리
    const a = loadAccounts().find((x) => x.uid === u);
    return a ? { uid: a.uid, id: a.id, name: a.name } : null;
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export function getUser(req: Request): AppUser | null {
  return readSessionToken(readCookie(req, COOKIE));
}

function isHttps(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return req.url.startsWith("https:");
}

export function sessionCookie(req: Request, token: string | null): string {
  const parts = [
    `${COOKIE}=${token ? encodeURIComponent(token) : ""}`,
    "Path=/",
    "HttpOnly", // 자바스크립트로 읽을 수 없음
    "SameSite=Lax",
    `Max-Age=${token ? SESSION_DAYS * 86400 : 0}`,
  ];
  if (isHttps(req)) parts.push("Secure");
  return parts.join("; ");
}

// AI를 쓰는 API 앞에서 호출: 로그인 안 했으면 401
// (유료 API 키를 아무나 쓰지 못하게 막는 역할도 함)
export function requireUser(req: Request): AppUser | NextResponse {
  const user = getUser(req);
  if (user) return user;
  return NextResponse.json({ error: "로그인이 필요해요. 다시 로그인해 주세요.", code: "AUTH" }, { status: 401 });
}

// 비밀번호 무작정 대입 막기: 같은 IP에서 10분에 10번 틀리면 잠깐 막음
const FAIL_WINDOW = 10 * 60 * 1000;
const FAIL_LIMIT = 10;
const fails = new Map<string, number[]>();

function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

export function loginBlocked(req: Request, now = Date.now()): number {
  const list = (fails.get(clientIp(req)) ?? []).filter((t) => now - t < FAIL_WINDOW);
  fails.set(clientIp(req), list);
  if (list.length < FAIL_LIMIT) return 0;
  return Math.ceil((list[0] + FAIL_WINDOW - now) / 1000);
}

export function recordLoginFail(req: Request, now = Date.now()) {
  const ip = clientIp(req);
  fails.set(ip, [...(fails.get(ip) ?? []), now]);
  if (fails.size > 5000) fails.clear();
}

export function clearLoginFails(req: Request) {
  fails.delete(clientIp(req));
}
