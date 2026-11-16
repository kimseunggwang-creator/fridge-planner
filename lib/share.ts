import type { PlanResult } from "./plan";
import { sanitizeSettings } from "./settings";
import type { SavedPlan } from "./plans";

// 식단을 링크 하나로 저장·공유
// - 사파리와 "홈 화면 앱", 노트북과 폰은 저장 공간이 서로 달라서, 다른 곳에서 열려면 링크로 옮겨야 함
// - 식단 내용은 링크의 # 뒤에 압축해서 넣음 → 서버로 전송되지 않음 (개인정보 보호)

type Payload = {
  v: 1;
  title: string;
  createdAt: number;
  result: PlanResult;
  receipt: SavedPlan["receipt"];
  cooked: string[];
};

function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): ArrayBuffer {
  let b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i);
  return buf;
}

async function transform(input: Blob, stream: GenericTransformStream): Promise<ArrayBuffer> {
  // 타입스크립트 버전에 따라 스트림 타입이 까다로워서 느슨하게 변환
  const readable = (input.stream() as ReadableStream<unknown>).pipeThrough(
    stream as unknown as ReadableWritablePair<unknown, unknown>
  );
  return new Response(readable as ReadableStream).arrayBuffer();
}

export async function encodePlan(p: SavedPlan): Promise<string> {
  const payload: Payload = {
    v: 1,
    title: p.title,
    createdAt: p.createdAt,
    result: p.result,
    receipt: p.receipt,
    cooked: p.cooked,
  };
  const json = JSON.stringify(payload);
  if (typeof CompressionStream !== "undefined") {
    try {
      return "z" + toBase64Url(await transform(new Blob([json]), new CompressionStream("deflate")));
    } catch {
      // 압축 실패 시 압축 없이
    }
  }
  return "j" + toBase64Url(await new Blob([json]).arrayBuffer());
}

export async function decodePlan(code: string): Promise<Payload | null> {
  try {
    const kind = code[0];
    const buf = fromBase64Url(code.slice(1));
    let jsonBuf: ArrayBuffer;
    if (kind === "z") {
      if (typeof DecompressionStream === "undefined") return null;
      jsonBuf = await transform(new Blob([buf]), new DecompressionStream("deflate"));
    } else if (kind === "j") {
      jsonBuf = buf;
    } else {
      return null;
    }
    const obj = JSON.parse(new TextDecoder().decode(jsonBuf)) as Payload;
    if (obj?.v !== 1 || !obj.result || !Array.isArray(obj.result.plan?.days)) return null;
    obj.result.settings = sanitizeSettings(obj.result.settings);
    obj.result.attempts = Array.isArray(obj.result.attempts) ? obj.result.attempts : [];
    return {
      ...obj,
      title: String(obj.title ?? "받은 식단").slice(0, 60),
      createdAt: Number(obj.createdAt) || Date.now(),
      cooked: Array.isArray(obj.cooked) ? obj.cooked.map(String) : [],
      receipt: obj.receipt ?? null,
    };
  } catch {
    return null;
  }
}

export function shareUrl(code: string): string {
  return `${location.origin}/#plan=${code}`;
}

export function readShareCode(): string | null {
  const m = location.hash.match(/^#plan=([A-Za-z0-9_-]+)$/);
  return m ? m[1] : null;
}
