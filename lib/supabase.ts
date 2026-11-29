// Supabase 회원 인증 (서버 전용)
// 패키지를 따로 설치하지 않고 Supabase Auth의 REST API를 fetch로 직접 부름
// 필요한 환경변수: SUPABASE_URL, SUPABASE_ANON_KEY (탈퇴 기능은 SUPABASE_SERVICE_ROLE_KEY 추가)

export type SupaUser = { id: string; email: string; name: string };

export class SupaError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
}

export function deleteConfigured(): boolean {
  return supabaseConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function baseUrl(): string {
  return String(process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
}

// 예전 키(eyJ…로 시작하는 JWT)는 Authorization에도 넣고, 새 키(sb_…)는 apikey 헤더만 사용
function keyHeaders(key: string): Record<string, string> {
  const h: Record<string, string> = { apikey: key };
  if (key.startsWith("eyJ")) h.Authorization = `Bearer ${key}`;
  return h;
}

// Supabase 오류 코드 → 사용자에게 보여줄 한국어 문장
const MESSAGES: Record<string, string> = {
  user_already_exists: "이미 가입된 이메일이에요. 로그인하거나 비밀번호 찾기를 이용해 주세요.",
  email_exists: "이미 가입된 이메일이에요. 로그인하거나 비밀번호 찾기를 이용해 주세요.",
  weak_password: "비밀번호가 너무 쉬워요. 8자 이상, 영문과 숫자를 섞어 주세요.",
  email_address_invalid: "이메일 주소 형식이 올바르지 않아요.",
  validation_failed: "입력한 값이 올바르지 않아요.",
  invalid_credentials: "아이디 또는 비밀번호가 맞지 않아요.",
  email_not_confirmed: "이메일 인증을 아직 마치지 않았어요. 받은 인증번호를 입력해 주세요.",
  otp_expired: "인증번호가 틀렸거나 만료됐어요. 다시 확인하거나 새 인증번호를 받아 주세요.",
  otp_disabled: "인증번호 로그인이 꺼져 있어요. Supabase 설정을 확인해 주세요.",
  over_email_send_rate_limit: "인증 메일을 너무 많이 보냈어요. 잠시 후 다시 시도해 주세요.",
  over_request_rate_limit: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
  email_address_not_authorized:
    "지금 설정으로는 이 주소로 메일을 보낼 수 없어요. (Supabase 기본 메일은 팀 멤버에게만 발송) 관리자가 메일 발송(SMTP)을 설정해야 해요.",
  signup_disabled: "지금은 회원가입을 받지 않아요.",
  same_password: "이전과 다른 비밀번호를 입력해 주세요.",
  user_not_found: "계정을 찾을 수 없어요.",
};

type Raw = Record<string, unknown>;

async function call(path: string, init: { method?: string; body?: unknown; key?: string; bearer?: string }): Promise<Raw> {
  if (!supabaseConfigured()) throw new SupaError("NOT_CONFIGURED", "회원가입 서버(Supabase)가 아직 설정되지 않았어요.", 503);
  const key = init.key ?? String(process.env.SUPABASE_ANON_KEY);
  const headers: Record<string, string> = { "Content-Type": "application/json", ...keyHeaders(key) };
  if (init.bearer) headers.Authorization = `Bearer ${init.bearer}`;

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}/auth/v1${path}`, {
      method: init.method ?? "POST",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new SupaError("NETWORK", "회원 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", 503);
  }
  const text = await res.text();
  let data: Raw = {};
  try {
    data = text ? (JSON.parse(text) as Raw) : {};
  } catch {
    // JSON이 아닌 응답
  }
  if (!res.ok) {
    const code = String(data.error_code ?? data.code ?? data.error ?? "").toLowerCase();
    const raw = String(data.msg ?? data.message ?? data.error_description ?? data.error ?? text).slice(0, 200);
    let c = code;
    if (!MESSAGES[c]) {
      if (/already (been )?registered|already exists/i.test(raw)) c = "user_already_exists";
      else if (/invalid login credentials/i.test(raw)) c = "invalid_credentials";
      else if (/email not confirmed/i.test(raw)) c = "email_not_confirmed";
      else if (/expired|invalid.*(otp|token)|token.*invalid/i.test(raw)) c = "otp_expired";
      else if (/rate limit/i.test(raw)) c = res.status === 429 ? "over_email_send_rate_limit" : "over_request_rate_limit";
      else if (/password/i.test(raw) && /(weak|short|least|characters)/i.test(raw)) c = "weak_password";
    }
    console.log(`[SUPABASE] ${path.split("?")[0]} ${res.status} ${c || "unknown"}`);
    throw new SupaError(c || "UNKNOWN", MESSAGES[c] ?? "회원 처리 중 오류가 났어요. 잠시 후 다시 시도해 주세요.", res.status >= 500 ? 502 : res.status === 429 ? 429 : 400);
  }
  return data;
}

function toUser(u: unknown): SupaUser | null {
  const x = (u ?? {}) as { id?: string; email?: string; user_metadata?: { name?: string } };
  if (!x.id || !x.email) return null;
  const name = String(x.user_metadata?.name ?? "").trim() || x.email.split("@")[0];
  return { id: x.id, email: x.email.toLowerCase(), name: name.slice(0, 20) };
}

function sessionUser(data: Raw): { user: SupaUser; accessToken: string } | null {
  const token = typeof data.access_token === "string" ? data.access_token : null;
  const user = toUser(data.user);
  return token && user ? { user, accessToken: token } : null;
}

// 회원가입 → 이메일 인증을 켜 두면 세션 없이 "인증번호를 보냈어요" 상태가 됨
export async function signUp(email: string, password: string, name: string): Promise<{ user: SupaUser | null; needVerify: boolean }> {
  const data = await call("/signup", { body: { email, password, data: { name } } });
  const s = sessionUser(data);
  if (s) return { user: s.user, needVerify: false }; // 이메일 인증이 꺼져 있으면 바로 가입 완료
  return { user: null, needVerify: true };
}

// 인증번호 확인 (가입 확인: email → 실패 시 예전 방식 signup / 비밀번호 찾기: recovery)
export async function verifyCode(email: string, token: string, kind: "signup" | "recovery") {
  if (kind === "recovery") {
    const s = sessionUser(await call("/verify", { body: { type: "recovery", email, token } }));
    if (!s) throw new SupaError("otp_expired", MESSAGES.otp_expired);
    return s;
  }
  try {
    const s = sessionUser(await call("/verify", { body: { type: "email", email, token } }));
    if (s) return s;
  } catch (e) {
    if (!(e instanceof SupaError) || e.code !== "otp_expired") throw e;
  }
  const s = sessionUser(await call("/verify", { body: { type: "signup", email, token } }));
  if (!s) throw new SupaError("otp_expired", MESSAGES.otp_expired);
  return s;
}

export async function resendCode(email: string, kind: "signup" | "recovery") {
  if (kind === "recovery") await call("/recover", { body: { email } });
  else await call("/resend", { body: { type: "signup", email } });
}

export async function signIn(email: string, password: string): Promise<SupaUser> {
  const s = sessionUser(await call("/token?grant_type=password", { body: { email, password } }));
  if (!s) throw new SupaError("invalid_credentials", MESSAGES.invalid_credentials, 400);
  return s.user;
}

export async function updatePassword(accessToken: string, password: string) {
  await call("/user", { method: "PUT", body: { password }, bearer: accessToken });
}

// 회원 탈퇴: 관리자 키로 계정 삭제 (서버에서만)
export async function deleteUser(id: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new SupaError("NO_SERVICE_KEY", "탈퇴 기능이 아직 설정되지 않았어요. (SUPABASE_SERVICE_ROLE_KEY 필요)", 503);
  await call(`/admin/users/${encodeURIComponent(id)}`, { method: "DELETE", key });
}

// 입력값 검사 (서버에서 한 번 더)
export function checkEmail(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? null : "이메일 주소를 정확히 입력해 주세요.";
}

export function checkPassword(pw: string): string | null {
  if (pw.length < 8) return "비밀번호는 8자 이상이어야 해요.";
  if (pw.length > 72) return "비밀번호가 너무 길어요. (72자 이하)";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "비밀번호에 영문과 숫자를 함께 넣어 주세요.";
  return null;
}
