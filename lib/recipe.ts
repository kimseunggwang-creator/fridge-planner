import type { Meal } from "./plan";
import type { Settings } from "./settings";

export type Recipe = { steps: string[]; tip: string | null; avoidWarning?: string | null };

export function buildRecipePrompt(meal: Meal, settings: Settings): string {
  const ingredients = meal.ingredients.map((g) => `${g.name} ${g.amount}${g.unit}`).join(", ");
  const extra = meal.missing_ingredients.length ? `\n추가로 필요한 재료: ${meal.missing_ingredients.join(", ")}` : "";
  const avoid = settings.avoid.length
    ? `\n- 알레르기·못 먹는 재료(${settings.avoid.join(", ")})와 그것이 들어간 소스·가공식품은 절대 쓰지 마.`
    : "";

  return `요리 초보 자취생이 따라 할 수 있는 ${settings.people}인분 레시피를 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

메뉴: ${meal.menu}
사용 재료 (${settings.people}인분 합계): ${ingredients}${extra}

규칙:
- 위 재료와 기본 양념(물, 소금, 후추, 설탕, 식용유, 간장) 외의 재료는 쓰지 마.${avoid}
- 각 단계에 불 세기와 시간을 구체적으로 써.
- 시간 범위는 물결표(~) 대신 하이픈으로 써. (예: 7-8분)
- 고기·해산물·계란은 속까지 충분히 익히는 과정을 반드시 포함해.
- 칼, 불, 기름을 다룰 때 다칠 위험이 있으면 짧게 주의사항을 넣어.

출력 형식:
{
  "steps": ["1단계 설명", "2단계 설명"],
  "tip": "맛있게 먹는 팁 한 줄, 없으면 null"
}`;
}
