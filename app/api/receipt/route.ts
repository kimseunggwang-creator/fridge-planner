import { NextResponse } from "next/server";
import { generate, parseJson } from "@/lib/gemini";
import { RECEIPT_PROMPT, type ReceiptItem } from "@/lib/receipt";
import { streamJson } from "@/lib/stream";
import { rateLimit } from "@/lib/ratelimit";

const ROLES = ["main", "side", "seasoning", "snack", "none"];

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;

  // 사진은 응답을 시작하기 전에 먼저 받아 둠
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "이미지가 없어요." }, { status: 400 });
  }
  if (file.size > 8 * 1024 * 1024) {
    return NextResponse.json({ error: "사진 용량이 너무 커요. 다시 찍어 주세요." }, { status: 413 });
  }
  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const mimeType = file.type || "image/jpeg";

  return streamJson(async () => {
    const ai = await generate({
      label: "receipt",
      contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64 } }, { text: RECEIPT_PROMPT }] }],
    });

    const data = parseJson<{ is_receipt?: boolean; items?: ReceiptItem[]; total?: number } & Record<string, unknown>>(
      ai.text
    );

    // 영수증이 아닌 사진이면 지어낸 결과 대신 안내 메시지
    if (data.is_receipt === false) {
      return {
        status: 422,
        body: { error: "영수증이 아닌 사진 같아요. 영수증 전체가 보이게 다시 찍어 주세요." },
      };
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
