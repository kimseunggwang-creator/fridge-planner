// 서버 전용: API 키는 이 파일을 통해서만 쓰이고 브라우저(아이폰)로는 절대 전달되지 않음
import { GoogleGenAI, type Content, type GenerateContentConfig } from "@google/genai";

export const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
// 빠른 영수증 판별용 모델. 가벼운 모델(예: Flash-Lite)을 따로 지정하면 본 모델의 무료 한도를 아낄 수 있음
// (무료 한도는 모델마다 따로 계산됨)
export const CHECK_MODEL = process.env.GEMINI_CHECK_MODEL || MODEL;

// AI 한 번 호출의 최대 대기 시간 (Vercel 무료 플랜 함수 제한 300초 안쪽)
const AI_TIMEOUT_MS = 170_000;
// 서버 혼잡(5xx) 재시도는 처음 60초 안에서만
const RETRY_WINDOW_MS = 60_000;
// 분당 한도 초과 시 이 시간(초) 이하만 기다렸다가 자동 재시도
const DEFAULT_MAX_WAIT_SEC = 30;

let client: GoogleGenAI | null = null;
// 이 조합(모델|생각 수준)이 thinkingLevel 설정을 지원하지 않으면 기억해 두고 다음부터 생략
const unsupportedThinking = new Set<string>();
// 분당 한도에 걸린 모델은 풀릴 때까지 기다림 (불필요한 요청으로 한도를 더 쓰지 않도록)
const cooldownUntil = new Map<string, number>();
// 하루 한도에 걸린 모델은 초기화 시각(미국 태평양 자정)까지 요청하지 않음
const dailyBlockedUntil = new Map<string, number>();

export type AiErrorCode =
  | "NO_KEY"
  | "BAD_KEY"
  | "MODEL"
  | "MODEL_QUOTA"
  | "RATE_LIMIT"
  | "RATE_LIMIT_DAY"
  | "BILLING"
  | "UNAVAILABLE"
  | "TIMEOUT"
  | "UNKNOWN";

const USER_MESSAGE: Record<AiErrorCode, string> = {
  NO_KEY: "서버에 GEMINI_API_KEY가 설정되지 않았어요. 환경변수를 확인해 주세요.",
  BAD_KEY: "AI API 키가 올바르지 않아요. GEMINI_API_KEY를 확인해 주세요.",
  MODEL: "AI 모델 이름이 올바르지 않거나 사용할 수 없어요. GEMINI_MODEL을 확인해 주세요.",
  MODEL_QUOTA: "이 AI 모델은 지금 등급에서 쓸 수 없어요(한도 0). 결제 연결을 확인하거나 GEMINI_MODEL을 바꿔 주세요.",
  RATE_LIMIT: "AI 사용량(분당 요청 수)을 잠시 넘었어요. 잠시 후 다시 시도해 주세요.",
  RATE_LIMIT_DAY: "오늘 쓸 수 있는 AI 사용량을 다 썼어요.",
  BILLING: "AI 사용 크레딧이 바닥났거나 결제 설정에 문제가 있어요. AI Studio의 결제(Billing) 화면을 확인해 주세요.",
  UNAVAILABLE: "AI 서버가 지금 붐벼요. 잠시 후 다시 시도해 주세요.",
  TIMEOUT: "AI 응답이 너무 오래 걸려서 중단했어요. 잠시 후 다시 시도해 주세요.",
  UNKNOWN: "AI 처리 중 오류가 발생했어요. 다시 시도해 주세요.",
};

const HTTP_STATUS: Record<AiErrorCode, number> = {
  NO_KEY: 500,
  BAD_KEY: 500,
  MODEL: 500,
  MODEL_QUOTA: 500,
  RATE_LIMIT: 429,
  RATE_LIMIT_DAY: 429,
  BILLING: 402,
  UNAVAILABLE: 503,
  TIMEOUT: 504,
  UNKNOWN: 500,
};

// 하루 한도 초기화 시각: 미국 태평양 시간 자정 → 한국 시간으로 표시 (서머타임 자동 반영)
export function nextPacificMidnight(now = new Date()): Date {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  const wallAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  const offsetMs = wallAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day + 1, 0, 0, 0) - offsetMs);
}

function koreanTime(ms: number): string {
  return new Date(ms).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export class AiError extends Error {
  code: AiErrorCode;
  status: number;
  userMessage: string;
  retryAfter?: number; // 몇 초 뒤 다시 시도하면 되는지 (분당 한도)
  resetAt?: number; // 하루 한도가 풀리는 시각 (ms)
  constructor(code: AiErrorCode, detail?: string, extra: { retryAfter?: number; resetAt?: number } = {}) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.retryAfter = extra.retryAfter;
    this.resetAt = extra.resetAt;
    let msg = USER_MESSAGE[code];
    if (code === "RATE_LIMIT" && extra.retryAfter) {
      msg = `AI 사용량(분당 요청 수)을 잠시 넘었어요. 약 ${extra.retryAfter}초 뒤에 다시 시도해 주세요.`;
    }
    if (code === "RATE_LIMIT_DAY" && extra.resetAt) {
      msg = `오늘 쓸 수 있는 AI 사용량을 다 썼어요. ${koreanTime(extra.resetAt)}에 다시 쓸 수 있어요. (이미 분석한 사진과 저장된 식단은 지금도 볼 수 있어요)`;
    }
    this.userMessage = msg;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AiError("NO_KEY");
  if (!client) client = new GoogleGenAI({ apiKey });
  return client;
}

// 생각 수준: GEMINI_THINKING (low / medium / high / default). 비워두면 low (응답 속도 우선)
export function resolveThinking(value?: string | null): string | null {
  const v = (value ?? process.env.GEMINI_THINKING ?? "low").trim().toLowerCase();
  if (!v || v === "default" || v === "off") return null;
  return v.toUpperCase();
}

export function thinkingLabel(): string {
  return (resolveThinking() ?? "default").toLowerCase();
}

// 이 모델이 지금 한도에 걸려 있는지 (빠른 판별처럼 꼭 필요하지 않은 요청은 이때 생략)
export function isQuotaLimited(model: string): boolean {
  const now = Date.now();
  return (cooldownUntil.get(model) ?? 0) > now || (dailyBlockedUntil.get(model) ?? 0) > now;
}

type ErrorKind = "thinking" | "quota" | "retryable" | AiErrorCode;

function errorText(e: unknown): string {
  return String((e as { message?: unknown })?.message ?? e);
}

function classify(e: unknown): ErrorKind {
  if (e instanceof AiError) return e.code;
  const status = Number((e as { status?: unknown })?.status) || 0;
  const msg = errorText(e);
  if (status === 400 && /thinking/i.test(msg)) return "thinking";
  // 선불 크레딧 소진·지출 한도·결제 문제는 기다려도 풀리지 않으므로 따로 구분
  // (주의: 일반 429 문구에도 "check your plan and billing details"가 들어 있어서 "billing" 한 단어로는 판단하지 않음)
  const isQuotaMetric = /quota exceeded for metric|PerMinute|PerDay/i.test(msg);
  if (
    !isQuotaMetric &&
    /no available credits|credit balance|prepay(ment)? (credit|balance)|spend(ing)? (cap|limit)|insufficient (funds|balance)|billing (account )?(is )?(disabled|not active|required)/i.test(msg)
  )
    return "BILLING";
  if (status === 429 || /resource_exhausted|quota|rate limit/i.test(msg)) return "quota";
  if (/api key|api_key|permission_denied|unauthenticated/i.test(msg) || status === 401 || status === 403) return "BAD_KEY";
  if (status === 404 || /not found.*model|model.*not found|is not supported/i.test(msg)) return "MODEL";
  if (status >= 500 || /unavailable|overloaded|internal|fetch failed|econnreset|etimedout|socket/i.test(msg)) return "retryable";
  return "UNKNOWN";
}

// 429 오류 내용 읽기: 하루 한도(quotaId에 PerDay)인지, 몇 초 뒤 다시 하라는지(retryDelay)
export function quotaInfo(e: unknown): { perDay: boolean; noFreeQuota: boolean; retryAfter: number | null } {
  const msg = errorText(e);
  const delay = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? msg.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return {
    perDay: /PerDay/i.test(msg),
    noFreeQuota: /limit:\s*0\b/.test(msg),
    retryAfter: delay ? Math.max(1, Math.ceil(Number(delay[1]))) : null,
  };
}

function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  const kind = classify(e);
  const detail = errorText(e).slice(0, 300);
  if (kind === "retryable") return new AiError("UNAVAILABLE", detail);
  if (kind === "quota") return new AiError("RATE_LIMIT", detail);
  if (kind === "thinking") return new AiError("UNKNOWN", detail);
  return new AiError(kind, detail);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new AiError("TIMEOUT", `${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (err) => {
        clearTimeout(t);
        reject(err);
      }
    );
  });
}

export type GenerateOptions = {
  label: string; // 로그용 이름 (receipt, plan, recipe, fridge)
  contents: Content[];
  model?: string; // 모델 지정 (없으면 GEMINI_MODEL)
  thinking?: string | null; // 생각 수준 지정 (undefined면 GEMINI_THINKING)
  retries?: number; // 자동 재시도 횟수 (기본 2, 꼭 필요하지 않은 요청은 0)
  maxWaitSec?: number; // 분당 한도에 걸렸을 때 기다려 줄 최대 시간(초)
  onWait?: (seconds: number) => void; // 기다리기 시작할 때 알림 (화면에 "N초 기다리는 중" 표시용)
};

export type GenerateResult = {
  text: string;
  seconds: number;
  model: string;
  thinking: string;
  usage: { input?: number; output?: number; thinking?: number; total?: number };
};

// Gemini 호출 공통 함수: JSON 응답 + 생각 수준 + 한도·오류 대처 + 시간 제한
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const model = opts.model || MODEL;
  const level = opts.thinking === undefined ? resolveThinking() : opts.thinking ? resolveThinking(opts.thinking) : null;
  const maxWait = opts.maxWaitSec ?? DEFAULT_MAX_WAIT_SEC;
  let retriesLeft = opts.retries ?? 2;
  const started = Date.now();

  for (;;) {
    // 하루 한도에 걸린 모델: 초기화 전까지는 요청하지 않고 바로 안내
    const blocked = dailyBlockedUntil.get(model) ?? 0;
    if (blocked > Date.now()) throw new AiError("RATE_LIMIT_DAY", "daily quota (cached)", { resetAt: blocked });

    // 분당 한도에 걸려 쉬는 중이면: 짧으면 기다렸다가 진행, 길거나 재시도 불가면 바로 안내
    const cool = cooldownUntil.get(model) ?? 0;
    if (cool > Date.now()) {
      const wait = Math.ceil((cool - Date.now()) / 1000);
      if (retriesLeft <= 0 || wait > maxWait) throw new AiError("RATE_LIMIT", "cooldown", { retryAfter: wait });
      retriesLeft--;
      opts.onWait?.(wait);
      console.warn(`[AI] ${opts.label} 분당 한도 대기 ${wait}초`);
      await sleep(wait * 1000);
    }

    const useThinking = level != null && !unsupportedThinking.has(`${model}|${level}`);
    const config: GenerateContentConfig = { responseMimeType: "application/json" };
    if (useThinking) {
      config.thinkingConfig = { thinkingLevel: level } as unknown as GenerateContentConfig["thinkingConfig"];
    }

    try {
      const res = await withTimeout(
        getClient().models.generateContent({ model, contents: opts.contents, config }),
        AI_TIMEOUT_MS
      );
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      const u = res.usageMetadata ?? {};
      const thinking = useThinking ? level!.toLowerCase() : "default";
      console.log(`[AI] ${opts.label} · ${model} · thinking=${thinking} · ${seconds}초 · 토큰 ${u.totalTokenCount ?? "?"}`);
      return {
        text: res.text ?? "",
        seconds,
        model,
        thinking,
        usage: {
          input: u.promptTokenCount,
          output: u.candidatesTokenCount,
          thinking: u.thoughtsTokenCount,
          total: u.totalTokenCount,
        },
      };
    } catch (e) {
      const kind = classify(e);

      if (kind === "thinking" && useThinking) {
        // 이 모델이 해당 생각 수준을 지원하지 않음 → 설정 없이 바로 다시 시도
        unsupportedThinking.add(`${model}|${level}`);
        console.warn(`[AI] ${model}은(는) thinking=${level}을 지원하지 않아 기본값으로 다시 시도해요.`);
        continue;
      }

      if (kind === "quota") {
        const q = quotaInfo(e);
        console.warn(`[AI] ${opts.label} 사용량 한도(429): ${errorText(e).replace(/\s+/g, " ").slice(0, 220)}`);
        if (q.noFreeQuota && !q.perDay) throw new AiError("MODEL_QUOTA", errorText(e).slice(0, 300));
        if (q.perDay) {
          // 하루 한도는 기다려도 안 풀림 → 재시도하지 않고 초기화 시각 안내
          const resetAt = nextPacificMidnight().getTime();
          dailyBlockedUntil.set(model, resetAt);
          throw new AiError("RATE_LIMIT_DAY", errorText(e).slice(0, 300), { resetAt });
        }
        const wait = q.retryAfter ?? 15;
        cooldownUntil.set(model, Date.now() + wait * 1000);
        continue; // 위의 "쉬는 중" 처리에서 기다릴지, 바로 안내할지 결정
      }

      if (kind === "retryable" && retriesLeft > 0 && Date.now() - started < RETRY_WINDOW_MS) {
        retriesLeft--;
        console.warn(`[AI] ${opts.label} 일시적 오류, 다시 시도: ${errorText(e).slice(0, 120)}`);
        await sleep(retriesLeft >= 1 ? 3000 : 8000);
        continue;
      }

      const err = toAiError(e);
      console.error(`[AI] ${opts.label} 실패 (${err.code}):`, err.message.slice(0, 200));
      throw err;
    }
  }
}

// AI가 JSON 앞뒤에 ```json 같은 표시를 붙여도 안전하게 읽기
export function parseJson<T>(text: string | undefined): T {
  const raw = (text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(raw) as T;
}
