// 브라우저에서 서버 API를 부를 때 쓰는 도우미
// 서버는 오래 걸리는 AI 작업 동안 "ping" 줄을 보내다가 마지막 줄에 결과를 보냄 (lib/stream.ts)

export type ApiResult<T> = { ok: boolean; status: number; data: T };

async function readResult<T>(res: Response): Promise<ApiResult<T>> {
  const text = await res.text();
  const type = res.headers.get("content-type") ?? "";

  if (type.includes("ndjson")) {
    const last = text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && l !== "ping")
      .pop();
    if (!last) throw new Error("AI 응답을 기다리다 연결이 끊겼어요. 다시 시도해 주세요.");
    const env = JSON.parse(last) as { status: number; body: T };
    return { ok: env.status >= 200 && env.status < 300, status: env.status, data: env.body };
  }

  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) as T };
  } catch {
    if (res.status === 504 || res.status === 524) {
      throw new Error("AI 응답이 너무 오래 걸려서 연결이 끊겼어요. 다시 시도해 주세요.");
    }
    throw new Error(`서버 응답 오류 (${res.status}): ${text.slice(0, 120)}`);
  }
}

function unwrap<T>(r: ApiResult<T>): T {
  if (!r.ok) {
    const msg = (r.data as { error?: string } | null)?.error;
    throw new Error(msg ?? `서버 오류 (${r.status})`);
  }
  return r.data;
}

// 실패 응답의 내용까지 직접 확인해야 할 때 사용
export async function postJsonRaw<T>(url: string, body: unknown, signal?: AbortSignal): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  return readResult<T>(res);
}

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return unwrap(await postJsonRaw<T>(url, body, signal));
}

export async function postForm<T>(url: string, form: FormData, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: "POST", body: form, signal });
  return unwrap(await readResult<T>(res));
}

// 아이폰 사진은 용량이 커서, 보내기 전에 긴 변 1600px로 줄임
export async function resizeImage(file: Blob, max = 1600): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이미지를 처리할 수 없어요.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 변환 실패"))), "image/jpeg", 0.85)
  );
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
