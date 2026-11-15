// 서버 전용: API 키는 이 파일을 통해서만 쓰이고 브라우저(아이폰)로는 절대 전달되지 않음
import { GoogleGenAI, type Content, type GenerateContentConfig } from "@google/genai";

export const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

// AI 한 번 호출의 최대 대기 시간 (Vercel 무료 플랜 함수 제한 300초 안쪽)
const AI_TIMEOUT_MS = 170_000;
// 일시적 오류(사용량 초과·서버 혼잡) 재시도는 처음 60초 안에서만
const RETRY_WINDOW_MS = 60_000;

let client: GoogleGenAI | null = null;
// 이 조합(모델|생각 수준)이 thinkingLevel 설정을 지원하지 않으면 기억해 두고 다음부터 생략
const unsupportedThinking = new Set<string>();

export type AiErrorCode = "NO_KEY" | "BAD_KEY" | "MODEL" | "RATE_LIMIT" | "UNAVAILABLE" | "TIMEOUT" | "UNKNOWN";

const USER_MESSAGE: Record<AiErrorCode, string> = {
  NO_KEY: "서버에 GEMINI_API_KEY가 설정되지 않았어요. 환경변수를 확인해 주세요.",
  BAD_KEY: "AI API 키가 올바르지 않아요. GEMINI_API_KEY를 확인해 주세요.",
  MODEL: "AI 모델 이름이 올바르지 않거나 사용할 수 없어요. GEMINI_MODEL을 확인해 주세요.",
  RATE_LIMIT: "AI 무료 사용량이 잠시 초과됐어요. 1-2분 뒤에 다시 시도해 주세요.",
  UNAVAILABLE: "AI 서버가 지금 붐벼요. 잠시 후 다시 시도해 주세요.",
  TIMEOUT: "AI 응답이 너무 오래 걸려서 중단했어요. 잠시 후 다시 시도해 주세요.",
  UNKNOWN: "AI 처리 중 오류가 발생했어요. 다시 시도해 주세요.",
};

const HTTP_STATUS: Record<AiErrorCode, number> = {
  NO_KEY: 500,
  BAD_KEY: 500,
  MODEL: 500,
  RATE_LIMIT: 429,
  UNAVAILABLE: 503,
  TIMEOUT: 504,
  UNKNOWN: 500,
};

export class AiError extends Error {
  code: AiErrorCode;
  status: number;
  userMessage: string;
  constructor(code: AiErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.userMessage = USER_MESSAGE[code];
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

type ErrorKind = "thinking" | "retryable" | AiErrorCode;

function classify(e: unknown): ErrorKind {
  if (e instanceof AiError) return e.code;
  const status = Number((e as { status?: unknown })?.status) || 0;
  const msg = String((e as { message?: unknown })?.message ?? e);
  if (status === 400 && /thinking/i.test(msg)) return "thinking";
  if (/api key|api_key|permission_denied|unauthenticated/i.test(msg) || status === 401 || status === 403) return "BAD_KEY";
  if (status === 404 || /not found.*model|model.*not found|is not supported/i.test(msg)) return "MODEL";
  if (status === 429 || /resource_exhausted|quota|rate limit/i.test(msg)) return "retryable";
  if (status >= 500 || /unavailable|overloaded|internal|fetch failed|econnreset|etimedout|socket/i.test(msg)) return "retryable";
  return "UNKNOWN";
}

function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  const kind = classify(e);
  const status = Number((e as { status?: unknown })?.status) || 0;
  const detail = String((e as { message?: unknown })?.message ?? e).slice(0, 300);
  if (kind === "retryable") return new AiError(status === 429 || /quota|exhausted|rate/i.test(detail) ? "RATE_LIMIT" : "UNAVAILABLE", detail);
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
  model?: string; // 실험용 모델 지정 (없으면 GEMINI_MODEL)
  thinking?: string | null; // 실험용 생각 수준 지정 (undefined면 GEMINI_THINKING)
};

export type GenerateResult = {
  text: string;
  seconds: number;
  model: string;
  thinking: string;
  usage: { input?: number; output?: number; thinking?: number; total?: number };
};

// Gemini 호출 공통 함수: JSON 응답 + 생각 수준 + 일시적 오류 재시도 + 시간 제한
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const model = opts.model || MODEL;
  const level = opts.thinking === undefined ? resolveThinking() : opts.thinking ? resolveThinking(opts.thinking) : null;
  const started = Date.now();

  for (let attempt = 1; ; attempt++) {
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
      if (kind === "retryable" && attempt < 3 && Date.now() - started < RETRY_WINDOW_MS) {
        console.warn(`[AI] ${opts.label} 일시적 오류, ${attempt}번째 재시도: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
        await sleep(attempt === 1 ? 3000 : 8000);
        continue;
      }
      const err = toAiError(e);
      console.error(`[AI] ${opts.label} 실패 (${err.code}):`, err.message);
      throw err;
    }
  }
}

// AI가 JSON 앞뒤에 ```json 같은 표시를 붙여도 안전하게 읽기
export function parseJson<T>(text: string | undefined): T {
  const raw = (text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(raw) as T;
}
