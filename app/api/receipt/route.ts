import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { RECEIPT_PROMPT, type ReceiptItem } from "@/lib/receipt";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.GEMINI_MODEL ?? "gemini-4-hydrogen";

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "이미지가 없어요." }, { status: 400 });
    }

    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");

    const res = await ai.models.generateContent({
      model: MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: file.type || "image/jpeg", data: base64 } },
            { text: RECEIPT_PROMPT },
          ],
        },
      ],
      config: { responseMimeType: "application/json" },
    });

    const data = JSON.parse(res.text ?? "{}");
    const items: ReceiptItem[] = (Array.isArray(data.items) ? data.items : []).map(
      (it: ReceiptItem, i: number) => ({ ...it, id: i + 1 })
    );

    // AI 계산을 믿지 않고 코드로 직접 합계 검증
    const itemsSum = items.reduce((s, it) => s + (Number(it.price) || 0), 0);

    return NextResponse.json({
      ...data,
      items,
      check: { items_sum: itemsSum, matches: itemsSum === Number(data.total) },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: "영수증 분석에 실패했어요. 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}