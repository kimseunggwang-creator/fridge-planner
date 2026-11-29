import { NextResponse } from "next/server";
import { CHECK_MODEL, MODEL, generate, isQuotaLimited, parseJson, type GenerateResult } from "@/lib/gemini";
import { RECEIPT_CHECK_PROMPT, RECEIPT_PROMPT, type ReceiptItem } from "@/lib/receipt";
import { streamJson } from "@/lib/stream";
import { rateLimit } from "@/lib/ratelimit";
import { requireUser } from "@/lib/auth";

const ROLES = ["main", "side", "seasoning", "snack", "none"];
// 빠른 판별이 이 시간 안에 안 끝나면 기다리지 않고 전체 분석 결과로 판단
const CHECK_TIMEOUT_MS = 15_000;

type Verdict = { isReceipt: boolean | null; confident: boolean; what: string | null };

function notReceiptMessage(what: string | null) {
  return `영수증이 아닌 사진 같아요${what ? ` (${what})` : ""}. 영수증 전체가 보이게 다시 찍어 주세요.`;
}

// 작은 사진으로 "영수증인지"만 빠르게 확인. 실패하거나 늦으면 "모름"으로 처리 (전체 분석이 대신 판단)
// 꼭 필요한 요청이 아니라서 재시도·대기를 하지 않음 (무료 한도 절약)
async function quickCheck(mimeType: string, data: string): Promise<Verdict> {
  const unknown: Verdict = { isReceipt: null, confident: false, what: null };
  try {
    const res = await Promise.race([
      generate({
        label: "receipt-check",
        model: CHECK_MODEL,
        thinking: "low",
        retries: 0,
        maxWaitSec: 0,
        contents: [{ role: "user", parts: [{ inlineData: { mimeType, data } }, { text: RECEIPT_CHECK_PROMPT }] }],
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), CHECK_TIMEOUT_MS)),
    ]);
    if (!res) return unknown;
    const j = parseJson<{ is_receipt?: unknown; confidence?: unknown; what?: unknown }>(res.text);
    return {
      isReceipt: typeof j.is_receipt === "boolean" ? j.is_receipt : null,
      confident: j.confidence !== "low",
      what: typeof j.what === "string" && j.what.trim() ? j.what.trim().slice(0, 30) : null,
    };
  } catch {
    return unknown;
  }
}

async function readImage(form: FormData, key: string) {
  const file = form.get(key);
  if (!(file instanceof File) || file.size === 0) return null;
  return { mimeType: file.type || "image/jpeg", data: Buffer.from(await file.arrayBuffer()).toString("base64"), size: file.size };
}

export async function POST(req: Request) {
  const user = requireUser(req);
  if (user instanceof Response) return user;
  const limited = rateLimit(req);
  if (limited) return limited;

  // 사진은 응답을 시작하기 전에 먼저 받아 둠
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const image = await readImage(form, "image");
  if (!image) {
    return NextResponse.json({ error: "이미지가 없어요." }, { status: 400 });
  }
  if (image.size > 8 * 1024 * 1024) {
    return NextResponse.json({ error: "사진 용량이 너무 커요. 다시 찍어 주세요." }, { status: 413 });
  }
  const thumb = await readImage(form, "thumb"); // 빠른 판별용 작은 사진 (512px)
  const force = form.get("force") === "1"; // "그래도 분석하기"를 누른 경우 빠른 판별 생략

  return streamJson(async (emit) => {
    // 전체 분석과 빠른 판별을 동시에 시작
    const full = generate({
      label: "receipt",
      onWait: (seconds) => emit({ stage: "waiting", seconds }),
      // inlineData에는 mimeType·data만 넣어야 함 (다른 필드가 섞이면 API가 거부할 수 있음)
      contents: [
        { role: "user", parts: [{ inlineData: { mimeType: image.mimeType, data: image.data } }, { text: RECEIPT_PROMPT }] },
      ],
    });
    full.catch(() => {}); // 빠른 판별로 먼저 끝내는 경우에도 오류가 새지 않게

    let ai: GenerateResult | null = null;
    // 한도에 걸린 상태면 빠른 판별은 건너뜀 (남은 무료 한도를 본 분석에 쓰도록)
    const skipCheck = isQuotaLimited(CHECK_MODEL) || (CHECK_MODEL === MODEL && isQuotaLimited(MODEL));
    if (!force && thumb && !skipCheck) {
      const first = await Promise.race([
        quickCheck(thumb.mimeType, thumb.data).then((v) => ({ kind: "check" as const, v })),
        full.then(
          (r) => ({ kind: "full" as const, r }),
          () => ({ kind: "fullError" as const })
        ),
      ]);

      if (first.kind === "check") {
        if (first.v.isReceipt === false && first.v.confident) {
          // 영수증이 아님이 확실 → 전체 분석을 기다리지 않고 바로 안내
          return {
            status: 422,
            body: { error: notReceiptMessage(first.v.what), code: "NOT_RECEIPT", what: first.v.what, canForce: true },
          };
        }
        if (first.v.isReceipt === true) emit({ stage: "verified" });
      } else if (first.kind === "full") {
        ai = first.r;
      }
      // fullError면 아래에서 await full이 오류를 던짐 → 사용자용 메시지로 변환됨
    }

    if (!ai) ai = await full;

    const data = parseJson<{ is_receipt?: boolean; items?: ReceiptItem[]; total?: number } & Record<string, unknown>>(
      ai.text
    );

    // 전체 분석에서도 영수증이 아니라고 판단하면 지어낸 결과 대신 안내 (이중 확인)
    if (data.is_receipt === false) {
      return { status: 422, body: { error: notReceiptMessage(null), code: "NOT_RECEIPT", canForce: false } };
    }

    const items: ReceiptItem[] = (Array.isArray(data.items) ? data.items : []).map((it, i) => ({
      ...it,
      id: i + 1,
      name: String(it.name ?? it.raw_name ?? "알 수 없는 상품"),
      raw_name: String(it.raw_name ?? it.name ?? ""),
      category: String(it.category ?? "기타"),
      meal_role: (ROLES.includes(it.meal_role) ? it.meal_role : "none") as ReceiptItem["meal_role"],
      price: Number(it.price) || 0,
    }));

    // AI 계산을 믿지 않고 코드로 직접 합계 검증
    const itemsSum = items.reduce((s, it) => s + it.price, 0);
    const total = Number(data.total) || 0;

    return {
      status: 200,
      body: {
        ...data,
        total,
        items,
        check: { items_sum: itemsSum, matches: itemsSum === total },
        meta: { seconds: ai.seconds, model: ai.model, thinking: ai.thinking },
      },
    };
  });
}
