import { NextResponse } from "next/server";
import { generate, parseJson } from "@/lib/gemini";
import type { Meal } from "@/lib/plan";
import { buildRecipePrompt, type Recipe } from "@/lib/recipe";
import { findAvoidWord, sanitizeSettings } from "@/lib/settings";
import { streamJson } from "@/lib/stream";
import { rateLimit } from "@/lib/ratelimit";
import { requireUser } from "@/lib/auth";

export async function POST(req: Request) {
  const user = requireUser(req);
  if (user instanceof Response) return user;
  const limited = rateLimit(req);
  if (limited) return limited;

  let body: { meal?: Meal; settings?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const meal = body.meal;
  const settings = sanitizeSettings(body.settings);
  if (!meal || !meal.menu || !Array.isArray(meal.ingredients)) {
    return NextResponse.json({ error: "메뉴 정보가 없어요." }, { status: 400 });
  }

  return streamJson(async (emit) => {
    const ai = await generate({
      label: "recipe",
      onWait: (seconds) => emit({ stage: "waiting", seconds }),
      contents: [{ role: "user", parts: [{ text: buildRecipePrompt(meal, settings) }] }],
    });

    const data = parseJson<Partial<Recipe>>(ai.text);
    const recipe: Recipe = {
      steps: Array.isArray(data.steps) ? data.steps.map(String).filter(Boolean) : [],
      tip: data.tip ? String(data.tip) : null,
    };
    if (recipe.steps.length === 0) {
      return { status: 502, body: { error: "레시피를 만들지 못했어요. 다시 시도해 주세요." } };
    }

    // 레시피에도 알레르기 재료가 들어갔는지 코드로 한 번 더 검사
    const avoidWarning = findAvoidWord([...recipe.steps, recipe.tip ?? ""].join(" "), settings.avoid, "text");
    return { status: 200, body: { ...recipe, avoidWarning } };
  });
}
