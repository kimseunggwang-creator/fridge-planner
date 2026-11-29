import { NextResponse } from "next/server";
import { generate, parseJson } from "@/lib/gemini";
import { FRIDGE_PROMPT, normalizeFridgeItems } from "@/lib/fridge";
import { streamJson } from "@/lib/stream";
import { rateLimit } from "@/lib/ratelimit";
import { requireUser } from "@/lib/auth";

// 냉장고·식재료 사진 → 집에 이미 있는 재료 목록
export async function POST(req: Request) {
  const user = requireUser(req);
  if (user instanceof Response) return user;
  const limited = rateLimit(req);
  if (limited) return limited;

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

  return streamJson(async (emit) => {
    const ai = await generate({
      label: "fridge",
      onWait: (seconds) => emit({ stage: "waiting", seconds }),
      contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64 } }, { text: FRIDGE_PROMPT }] }],
    });
    const data = parseJson<{ is_food_photo?: boolean; items?: unknown[] }>(ai.text);
    if (data.is_food_photo === false) {
      return { status: 422, body: { error: "사진에서 식재료를 찾지 못했어요. 재료가 잘 보이게 다시 찍어 주세요." } };
    }
    const items = normalizeFridgeItems(data);
    if (items.length === 0) {
      return { status: 422, body: { error: "사진에서 식재료를 찾지 못했어요. 재료가 잘 보이게 다시 찍어 주세요." } };
    }
    return { status: 200, body: { items, meta: { seconds: ai.seconds, model: ai.model } } };
  });
}
