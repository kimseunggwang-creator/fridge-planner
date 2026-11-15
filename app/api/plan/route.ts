import { NextResponse } from "next/server";
import type { Content } from "@google/genai";
import { generate } from "@/lib/gemini";
import { MAX_DAYS_CAP, type Ingredient } from "@/lib/ingredients";
import {
  buildPlanPrompt,
  feedbackMessage,
  isValidationOk,
  normalizePlan,
  validatePlan,
  PLAN_PROMPT_VERSION,
  type PlanPromptVersion,
} from "@/lib/plan";
import { findAvoidWord, sanitizeSettings } from "@/lib/settings";
import { streamJson } from "@/lib/stream";
import { rateLimit } from "@/lib/ratelimit";

// 요청 1번 = AI 호출 1번.
// 검증에서 문제가 나오면 서버가 feedback(문제 설명)을 돌려주고,
// 앱(브라우저)이 previous(직전 AI 답 + feedback)를 담아 다시 요청한다.
export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;

  let body: {
    ingredients?: Ingredient[];
    days?: number;
    settings?: unknown;
    previous?: { text?: string; feedback?: string };
    overrides?: { thinking?: string; model?: string; promptVersion?: string };
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  const days = Math.round(Number(body.days));
  const settings = sanitizeSettings(body.settings);
  // 알레르기·못 먹는 재료는 서버에서도 한 번 더 제외 (앱이 이미 뺐더라도 안전하게)
  const ingredients = (Array.isArray(body.ingredients) ? body.ingredients.slice(0, 80) : []).filter(
    (i) => i && typeof i.name === "string" && !findAvoidWord(i.name, settings.avoid)
  );
  if (ingredients.length === 0) {
    return NextResponse.json({ error: "식단에 쓸 재료가 없어요." }, { status: 400 });
  }
  if (!(days >= 1 && days <= MAX_DAYS_CAP)) {
    return NextResponse.json({ error: `기간은 1-${MAX_DAYS_CAP}일 사이로 골라 주세요.` }, { status: 400 });
  }

  // 비교 실험용 설정 바꾸기는 개발 환경(npm run dev)에서만 허용
  const dev = process.env.NODE_ENV !== "production";
  const ov = dev ? body.overrides ?? {} : {};
  const promptVersion: PlanPromptVersion = ov.promptVersion === "basic" ? "basic" : PLAN_PROMPT_VERSION;

  const contents: Content[] = [
    { role: "user", parts: [{ text: buildPlanPrompt(ingredients, days, settings, promptVersion) }] },
  ];
  if (body.previous?.text && body.previous.feedback) {
    contents.push(
      { role: "model", parts: [{ text: String(body.previous.text).slice(0, 60000) }] },
      { role: "user", parts: [{ text: String(body.previous.feedback).slice(0, 5000) }] }
    );
  }

  return streamJson(async () => {
    const ai = await generate({ label: "plan", contents, model: ov.model, thinking: ov.thinking });

    let parsed: unknown;
    try {
      parsed = JSON.parse(ai.text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, ""));
    } catch {
      return { status: 422, body: { error: "INVALID_JSON", rawText: ai.text, seconds: ai.seconds } };
    }

    const plan = normalizePlan(parsed, settings, days);
    const validation = validatePlan(plan, ingredients, settings, days);
    return {
      status: 200,
      body: {
        plan,
        validation,
        rawText: ai.text,
        seconds: ai.seconds,
        feedback: isValidationOk(validation) ? null : feedbackMessage(validation),
        meta: { model: ai.model, thinking: ai.thinking, promptVersion },
      },
    };
  });
}
