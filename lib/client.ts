// 브라우저에서 서버 API를 부를 때 쓰는 도우미
// 서버는 오래 걸리는 AI 작업 동안 "ping" 줄과 진행 상황 줄을 보내다가 마지막 줄에 결과를 보냄 (lib/stream.ts)

export type ApiResult<T> = { ok: boolean; status: number; data: T };
export type Progress = Record<string, unknown>;

// 서버가 보낸 오류 (code로 종류를 구분: 예) NOT_RECEIPT)
export class ApiError extends Error {
  status: number;
  code?: string;
  data: unknown;
  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
    this.code = (data as { code?: string } | null)?.code;
  }
}

async function readResult<T>(res: Response, onProgress?: (p: Progress) => void): Promise<ApiResult<T>> {
  const type = res.headers.get("content-type") ?? "";

  if (type.includes("ndjson") && res.body) {
    // 줄 단위로 바로바로 읽어서 진행 상황을 화면에 반영
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let final: { status: number; body: T } | null = null;
    const handle = (line: string) => {
      const l = line.trim();
      if (!l || l === "ping") return;
      const obj = JSON.parse(l) as { progress?: Progress; status?: number; body?: T };
      if (obj.progress) onProgress?.(obj.progress);
      else if (typeof obj.status === "number") final = { status: obj.status, body: obj.body as T };
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        handle(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
      }
      if (done) break;
    }
    handle(buffer);
    const result = final as { status: number; body: T } | null;
    if (!result) throw new Error("AI 응답을 기다리다 연결이 끊겼어요. 다시 시도해 주세요.");
    return { ok: result.status >= 200 && result.status < 300, status: result.status, data: result.body };
  }

  const text = await res.text();
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) as T };
  } catch {
    if (res.status === 504 || res.status === 524) {
      throw new Error("AI 응답이 너무 오래 걸려서 연결이 끊겼어요. 다시 시도해 주세요.");
    }
    throw new Error(`서버 응답 오류 (${res.status}): ${text.slice(0, 120)}`);
  }
}

// 로그인이 풀린 경우(쿠키 만료 등) 화면에 알려서 로그인 화면으로 보냄
export const AUTH_EXPIRED_EVENT = "fp:auth-expired";
function checkAuth(res: Response) {
  if (res.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
}

function unwrap<T>(r: ApiResult<T>): T {
  if (!r.ok) {
    const msg = (r.data as { error?: string } | null)?.error;
    throw new ApiError(msg ?? `서버 오류 (${r.status})`, r.status, r.data);
  }
  return r.data;
}

// 실패 응답의 내용까지 직접 확인해야 할 때 사용
export async function postJsonRaw<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal,
  onProgress?: (p: Progress) => void
): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  checkAuth(res);
  return readResult<T>(res, onProgress);
}

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return unwrap(await postJsonRaw<T>(url, body, signal));
}

export async function postForm<T>(
  url: string,
  form: FormData,
  signal?: AbortSignal,
  onProgress?: (p: Progress) => void
): Promise<T> {
  const res = await fetch(url, { method: "POST", body: form, signal });
  checkAuth(res);
  return unwrap(await readResult<T>(res, onProgress));
}

// 사진 줄이기 (아이폰 사진은 용량이 큼). <img>로 열어야 사진 방향(EXIF) 정보가 반영돼서 옆으로 눕지 않음
export async function resizeImage(file: Blob, max = 1600, quality = 0.85): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    } catch {
      try {
        const bmp = await createImageBitmap(file);
        source = bmp;
        width = bmp.width;
        height = bmp.height;
      } catch {
        throw new Error("이 사진 형식은 열 수 없어요. JPG·PNG 사진을 고르거나, 카메라로 다시 찍어 주세요.");
      }
    }
    if (!width || !height) throw new Error("사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.");

    const scale = Math.min(1, max / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("이미지를 처리할 수 없어요.");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 변환에 실패했어요."))), "image/jpeg", quality)
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function isAbort(e: unknown): boolean {
  return (e as { name?: string })?.name === "AbortError";
}

export function errorText(e: unknown): string {
  if (isAbort(e)) return "요청을 취소했어요.";
  // fetch 자체가 실패하면 TypeError (사파리: "Load failed")
  if (e instanceof TypeError) return "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.";
  return e instanceof Error ? e.message : "알 수 없는 오류가 발생했어요.";
}
