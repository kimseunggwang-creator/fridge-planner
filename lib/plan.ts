import type { Ingredient } from "./ingredients";
import { findAvoidWord, type Settings } from "./settings";

export type MealType = "breakfast" | "lunch" | "dinner";

export type PlanIngredient = { id: number | null; name: string; amount: number; unit: string };

export type Meal = {
  meal_type: MealType;
  menu: string;
  ingredients: PlanIngredient[];
  missing_ingredients: string[];
  cook_time_min: number;
  estimated_kcal: number; // 1인분 기준
};

export type MealPlan = { days: { day: number; meals: Meal[] }[] };

export type UsageRow = {
  id: number;
  name: string;
  unit: string;
  storage: Ingredient["storage"];
  total: number;
  used: number;
  left: number;
  problem: "leftover" | "overuse" | null;
};

export type AvoidHit = { day: number; meal_type: MealType; menu: string; word: string };

export type Validation = {
  rows: UsageRow[];
  problems: UsageRow[]; // 재료 사용량 문제
  avoidHits: AvoidHit[]; // 알레르기·못 먹는 재료가 들어간 끼니
  missingMeals: number; // 비어 있는 끼니 수
  dailyKcal: number[]; // 1인 하루 칼로리
  kcalWarnings: number[]; // 목표 칼로리와 25% 이상 차이 나는 날
};

export type Attempt = {
  attempt: number;
  seconds: number;
  invalidJson?: boolean;
  error?: string; // 재요청이 실패해서(예: 사용량 한도) 앞선 결과를 보여주는 경우
  problems: { name: string; problem: "leftover" | "overuse"; used: number; total: number; unit: string }[];
  avoidHits: AvoidHit[];
  missingMeals: number;
};

// 서버 /api/plan 한 번의 응답 (AI 호출 1회)
export type PlanApiResponse = {
  plan: MealPlan;
  validation: Validation;
  rawText: string;
  seconds: number;
  feedback: string | null; // 문제가 있으면 AI에게 다시 보낼 메시지 (서버가 만들어 줌)
  meta: { model: string; thinking: string; promptVersion: PlanPromptVersion };
};

// 앱이 화면에 보여주고 저장하는 최종 결과
export type PlanResult = {
  plan: MealPlan;
  validation: Validation;
  attempts: Attempt[];
  settings: Settings;
  days: number;
  ingredientsKey?: string; // 식단을 만들 때 쓴 재료 (재료를 바꿨는지 비교용)
};

// 식단표 칸 하나를 가리키는 키 (요리 완료·레시피 저장용)
export const mealKey = (day: number, type: MealType) => `${day}-${type}`;

export const MEAL_LABEL: Record<MealType, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁" };

export function mealTypes(settings: Settings): MealType[] {
  return settings.skipBreakfast ? ["lunch", "dinner"] : ["breakfast", "lunch", "dinner"];
}

export function isValidationOk(v: Validation): boolean {
  return v.problems.length === 0 && v.avoidHits.length === 0 && v.missingMeals === 0;
}

export type PlanPromptVersion = "basic" | "final";
export const PLAN_PROMPT_VERSION: PlanPromptVersion = "final";

// basic: 규칙 없이 요청만 하는 단순 프롬프트 (비교 실험용) / final: 앱에서 쓰는 최종 프롬프트
export function buildPlanPrompt(
  ings: Ingredient[],
  days: number,
  settings: Settings,
  version: PlanPromptVersion = PLAN_PROMPT_VERSION
): string {
  const types = mealTypes(settings);
  const data = ings.map((i) => ({
    id: i.id,
    name: i.name,
    meal_role: i.meal_role,
    amount: i.amount,
    unit: i.unit,
    storage: i.storage,
    shelf_life_days: i.shelf_life_days,
    servings: i.servings,
  }));

  const people = settings.people;
  const schema = `{"days":[{"day":1,"meals":[{"meal_type":"${types[0]}","menu":"메뉴 이름","ingredients":[{"id":1,"name":"재료 이름","amount":250,"unit":"ml"}],"missing_ingredients":[],"cook_time_min":10,"estimated_kcal":500}]}]}`;

  if (version === "basic") {
    return `아래 재료로 ${days}일치 식단을 짜서 JSON으로만 답해줘. 인원 ${people}명, 끼니는 ${types.join(", ")}.${
      settings.avoid.length ? ` 못 먹는 재료: ${settings.avoid.join(", ")}.` : ""
    }
재료를 쓸 때는 id, name, amount(숫자), unit을 적어.

출력 형식:
${schema}

[재료 데이터]
${JSON.stringify(data)}`;
  }

  const extra: string[] = [];
  if (settings.avoid.length) {
    extra.push(
      `- 알레르기·못 먹는 재료: ${settings.avoid.join(", ")}. 이 재료와 이 재료가 들어간 식품(소스, 가공식품 포함)은 절대 쓰지 마.`
    );
  }
  if (settings.targetKcal) {
    extra.push(`- 1인 하루 목표 칼로리는 약 ${settings.targetKcal}kcal야. 하루 합계가 이 값의 ±15% 안에 들도록 구성해.`);
  }

  return `너는 자취생을 위한 식단 플래너야. 아래 [재료 데이터]로 ${days}일치 식단을 짜서 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

재료 식별:
- 영수증 재료를 쓸 때는 반드시 [재료 데이터]의 id와 name을 그대로 써.
- 사용량(amount)은 숫자로, 단위(unit)는 [재료 데이터]의 unit과 똑같이 써.

배치 조건:
- 인원 ${people}명. 끼니는 ${types.join(", ")} (하루 ${types.length}끼). ${days}일 모두 이 끼니를 빠짐없이 채워.
- 각 끼니의 재료 사용량은 ${people}인분 합계로 써. estimated_kcal은 1인분 기준으로 써.
- side 재료(우유, 과일 등)는 끼니에 곁들이는 용도로 배치해.
- storage가 fridge인 main·side 재료는 기간 안에 전량 사용하는 것을 최우선으로 해. 각 재료의 사용량 합계가 amount와 같아야 해.
- 어떤 재료도 사용량 합계가 amount를 넘으면 안 돼.
- shelf_life_days가 짧은 재료부터 앞쪽 날짜에 배치해. 각 재료는 shelf_life_days가 지난 날짜에는 쓰지 마.
- freezer와 room 재료는 남아도 돼.
- 집에 기본으로 있다고 가정하는 재료: 물, 소금, 후추, 설탕, 식용유, 간장, 밥(쌀). 이 재료는 id를 null로 써.
- 그 외에 필요한 재료는 missing_ingredients에 적어. (예: "식빵 2장")
- 맛의 조합이 자연스러운 메뉴로 구성하고, 같은 메뉴가 연달아 반복되지 않게 해.
- 단, missing_ingredients로 보충해도 [재료 데이터]가 중심이 되는 식사를 한 끼도 만들 수 없을 때만(예: 음료·양념뿐) 식단 대신 {"impossible":true,"reason":"이유를 한국어 한 문장으로"} 만 답해. 재료가 조금이라도 끼니에 쓸 만하면 식단을 짜.
${extra.join("\n")}

출력 형식 (공백 없이 짧게 써도 돼):
${schema}

[재료 데이터]
${JSON.stringify(data)}`;
}

// AI 응답을 안전한 형태로 정리 (빠진 필드, 문자열 숫자, 허용되지 않은 끼니 등)
export function normalizePlan(raw: unknown, settings: Settings, requestedDays?: number): MealPlan {
  const allowed = mealTypes(settings);
  const obj = (raw ?? {}) as { days?: unknown };
  const days = Array.isArray(obj.days) ? obj.days : [];
  const normalized = {
    days: days.map((d, di) => {
      const dd = d as { day?: unknown; meals?: unknown };
      const meals = Array.isArray(dd.meals) ? dd.meals : [];
      return {
        day: Number(dd.day) || di + 1,
        meals: meals
          .map((m) => {
            const mm = m as Partial<Meal> & { ingredients?: unknown; missing_ingredients?: unknown };
            const ingredients = Array.isArray(mm.ingredients) ? mm.ingredients : [];
            return {
              meal_type: mm.meal_type as MealType,
              menu: String(mm.menu ?? "메뉴"),
              ingredients: ingredients.map((g) => {
                const gg = g as Partial<PlanIngredient>;
                return {
                  id: gg.id == null ? null : Number(gg.id),
                  name: String(gg.name ?? ""),
                  amount: Number(gg.amount) || 0,
                  unit: String(gg.unit ?? ""),
                };
              }),
              missing_ingredients: Array.isArray(mm.missing_ingredients)
                ? (mm.missing_ingredients as unknown[]).map(String)
                : [],
              cook_time_min: Number(mm.cook_time_min) || 0,
              estimated_kcal: Number(mm.estimated_kcal) || 0,
            };
          })
          .filter((m) => allowed.includes(m.meal_type)),
      };
    }),
  };

  // 요청한 기간 밖의 날짜·중복된 날짜는 버리고 날짜순 정렬
  const seen = new Set<number>();
  normalized.days = normalized.days
    .filter((d) => d.day >= 1 && (!requestedDays || d.day <= requestedDays))
    .sort((a, b) => a.day - b.day)
    .filter((d) => (seen.has(d.day) ? false : (seen.add(d.day), true)));
  return normalized;
}

// AI 결과를 믿지 않고 코드로 직접 검사: 재료 사용량, 알레르기, 빈 끼니, 칼로리
export function validatePlan(plan: MealPlan, ings: Ingredient[], settings: Settings, days: number): Validation {
  const used = new Map<number, number>();
  const avoidHits: AvoidHit[] = [];
  const types = mealTypes(settings);
  let missingMeals = 0;

  for (let dayNo = 1; dayNo <= days; dayNo++) {
    const day = plan.days.find((d) => d.day === dayNo);
    for (const t of types) {
      if (!day || !day.meals.some((m) => m.meal_type === t)) missingMeals++;
    }
  }

  for (const day of plan.days) {
    for (const meal of day.meals) {
      for (const g of meal.ingredients) {
        if (g.id != null) used.set(g.id, (used.get(g.id) ?? 0) + g.amount);
      }
      if (settings.avoid.length) {
        const names = [...meal.ingredients.map((g) => g.name), ...meal.missing_ingredients];
        const word =
          names.map((n) => findAvoidWord(n, settings.avoid, "name")).find(Boolean) ??
          findAvoidWord(meal.menu, settings.avoid, "text");
        if (word) avoidHits.push({ day: day.day, meal_type: meal.meal_type, menu: meal.menu, word });
      }
    }
  }

  const rows: UsageRow[] = ings.map((i) => {
    const u = Math.round((used.get(i.id) ?? 0) * 10) / 10;
    const left = Math.round((i.amount - u) * 10) / 10;
    const tolerance = i.amount * 0.1; // 10% 이내 오차는 허용
    let problem: UsageRow["problem"] = null;
    if (u > i.amount + tolerance) problem = "overuse";
    else if (i.storage === "fridge" && i.meal_role !== "seasoning" && left > tolerance) problem = "leftover";
    return { id: i.id, name: i.name, unit: i.unit, storage: i.storage, total: i.amount, used: u, left, problem };
  });

  const dailyKcal = plan.days.map((d) => d.meals.reduce((s, m) => s + m.estimated_kcal, 0));
  const kcalWarnings = settings.targetKcal
    ? dailyKcal
        .map((k, i) => (Math.abs(k - settings.targetKcal!) > settings.targetKcal! * 0.25 ? plan.days[i].day : -1))
        .filter((d) => d > 0)
    : [];

  return { rows, problems: rows.filter((r) => r.problem), avoidHits, missingMeals, dailyKcal, kcalWarnings };
}

// 검증에서 문제가 나오면 AI에게 보낼 재요청 메시지
export function feedbackMessage(v: Validation): string {
  const lines: string[] = [];
  for (const p of v.problems) {
    lines.push(
      p.problem === "leftover"
        ? `- ${p.name}(id ${p.id}): ${p.total}${p.unit} 중 ${p.used}${p.unit}만 사용해서 ${p.left}${p.unit}이 남아. 냉장 재료라 상하기 전에 전부 써야 해.`
        : `- ${p.name}(id ${p.id}): ${p.total}${p.unit}밖에 없는데 ${p.used}${p.unit}을 사용했어. 가진 양을 넘으면 안 돼.`
    );
  }
  for (const h of v.avoidHits) {
    lines.push(`- ${h.day}일차 ${MEAL_LABEL[h.meal_type]} "${h.menu}"에 먹으면 안 되는 "${h.word}"이(가) 들어 있어. 다른 메뉴로 바꿔.`);
  }
  if (v.missingMeals > 0) lines.push(`- 비어 있는 끼니가 ${v.missingMeals}개 있어. 모든 날의 모든 끼니를 채워.`);

  return `방금 식단을 검사했더니 아래 문제가 있어.
${lines.join("\n")}

이 문제를 고친 전체 식단을 같은 JSON 형식으로 다시 답해줘. 나머지 조건도 그대로 지켜.`;
}

export function toAttempt(attempt: number, seconds: number, v: Validation): Attempt {
  return {
    attempt,
    seconds,
    problems: v.problems.map((p) => ({
      name: p.name,
      problem: p.problem as "leftover" | "overuse",
      used: p.used,
      total: p.total,
      unit: p.unit,
    })),
    avoidHits: v.avoidHits,
    missingMeals: v.missingMeals,
  };
}
