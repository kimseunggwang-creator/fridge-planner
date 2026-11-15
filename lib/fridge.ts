import type { Ingredient } from "./ingredients";

// 냉장고·식재료 사진에서 AI가 찾은 재료
export type FridgeItem = {
  name: string;
  meal_role: Ingredient["meal_role"];
  amount: number;
  unit: string;
  storage: Ingredient["storage"];
  shelf_life_days: number;
  servings: number | null;
  confidence: "high" | "low";
};

export const FRIDGE_PROMPT = `이 사진은 냉장고 안이나 집에 있는 식재료 사진이야. 보이는 식재료를 아래 형식의 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

{
  "is_food_photo": 식재료가 보이면 true, 식재료가 없는 사진이면 false,
  "items": [
    {
      "name": "일반적인 재료 이름 (예: 계란, 양파, 우유)",
      "meal_role": "main(조리 주재료) / side(조리 없이 곁들이는 식품) / seasoning(양념·소스) 중 하나",
      "amount": 보이는 양(숫자),
      "unit": "g / ml / 개 중 하나",
      "storage": "fridge / freezer / room 중 하나",
      "shelf_life_days": 이미 보관 중인 재료라고 보고 앞으로 먹을 수 있는 예상 일수(숫자, 확실하지 않으면 짧게),
      "servings": 1인분 기준 몇 끼 분량인지(숫자, seasoning은 null),
      "confidence": "high 또는 low"
    }
  ]
}

규칙:
- 사진에서 실제로 보이는 것만 써. 포장에 가려 내용물을 알 수 없으면 빼거나 confidence를 low로 해.
- 과자, 음료, 술 같은 간식은 빼.
- 같은 재료는 하나로 합쳐서 양을 더해.
- 양을 정확히 알 수 없으면 보이는 개수나 일반적인 포장 단위로 추정하고 confidence를 low로 해.
- 식재료가 없는 사진이면 {"is_food_photo": false, "items": []}만 답하고, 내용을 지어내지 마.
- 사람 얼굴, 이름, 주소 같은 개인정보는 절대 쓰지 마.`;

const ROLES: Ingredient["meal_role"][] = ["main", "side", "seasoning"];
const STORAGES: Ingredient["storage"][] = ["fridge", "freezer", "room"];

// AI 응답을 안전한 형태로 정리
export function normalizeFridgeItems(raw: unknown): FridgeItem[] {
  const items = Array.isArray((raw as { items?: unknown })?.items) ? (raw as { items: unknown[] }).items : [];
  return items
    .map((r) => {
      const it = (r ?? {}) as Partial<FridgeItem>;
      const role = ROLES.includes(it.meal_role as Ingredient["meal_role"]) ? (it.meal_role as Ingredient["meal_role"]) : "main";
      return {
        name: String(it.name ?? "").trim(),
        meal_role: role,
        amount: Number(it.amount) > 0 ? Number(it.amount) : 1,
        unit: String(it.unit ?? "개").trim() || "개",
        storage: STORAGES.includes(it.storage as Ingredient["storage"]) ? (it.storage as Ingredient["storage"]) : "fridge",
        shelf_life_days: Math.max(1, Math.round(Number(it.shelf_life_days) || 3)),
        servings: role === "seasoning" ? null : Math.max(1, Math.round(Number(it.servings) || 1)),
        confidence: it.confidence === "low" ? "low" : "high",
      } satisfies FridgeItem;
    })
    .filter((it) => it.name.length > 0)
    .slice(0, 40);
}

// 재료 목록에 붙일 수 있게 id를 매겨 변환 (startId부터)
export function fridgeToIngredients(items: FridgeItem[], startId: number): Ingredient[] {
  return items.map((it, i) => ({
    id: startId + i,
    raw_name: "냉장고 사진",
    name: it.name,
    meal_role: it.meal_role,
    amount: it.amount,
    unit: it.unit,
    storage: it.storage,
    shelf_life_days: it.shelf_life_days,
    servings: it.servings,
    confidence: it.confidence,
  }));
}
