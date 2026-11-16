import type { ReceiptResult } from "./receipt";

// 같은 사진을 다시 분석하면 AI를 또 부르지 않고 저장된 결과를 바로 보여줌 (이 기기에만 저장)
// 예시 영수증 체험이나 발표 데모를 반복할 때 기다리지 않아도 됨
const KEY = "fridge-planner-receipt-cache";
const MAX = 8;

type Entry = { hash: string; savedAt: number; result: ReceiptResult };

export async function hashBlob(blob: Blob): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

function load(): Entry[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Entry[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function getCachedReceipt(hash: string | null): ReceiptResult | null {
  if (!hash) return null;
  return load().find((e) => e.hash === hash)?.result ?? null;
}

export function putCachedReceipt(hash: string | null, result: ReceiptResult) {
  if (!hash) return;
  const rest = load().filter((e) => e.hash !== hash);
  const { fromCache: _ignored, ...clean } = result;
  void _ignored;
  const next = [{ hash, savedAt: Date.now(), result: clean }, ...rest].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 부족하면 캐시는 포기 (기능에는 지장 없음)
    try {
      localStorage.setItem(KEY, JSON.stringify(next.slice(0, 2)));
    } catch {
      // 무시
    }
  }
}
