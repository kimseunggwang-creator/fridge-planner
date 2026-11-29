import { NextResponse } from "next/server";
import { CHECK_MODEL, MODEL, thinkingLabel } from "@/lib/gemini";
import { PLAN_PROMPT_VERSION } from "@/lib/plan";

// "AI 사용 안내" 화면에 보여줄 정보 (API 키 같은 비밀값은 절대 포함하지 않음)
export async function GET() {
  return NextResponse.json({
    model: MODEL,
    checkModel: CHECK_MODEL,
    thinking: thinkingLabel(),
    receiptPrompt: "v3",
    planPrompt: PLAN_PROMPT_VERSION,
    keyConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
