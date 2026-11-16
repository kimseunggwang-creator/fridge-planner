import type { ReceiptItem } from "./receipt";

// 식단에 쓰는 재료 (사용자가 수정할 수 있는 형태)
export type Ingredient = {
  id: number;
  raw_name: string;
  name: string;
  meal_role: "main" | "side" | "seasoning";
  amount: number; // 숫자만 (예: 500)
  unit: string; // 단위 (g, ml, 개)
  storage: "fridge" | "freezer" | "room";
  shelf_life_days: number;
  servings: number | null;
  confidence: "high" | "low";
};

// 한 번에 짤 수 있는 최대 기간 (AI 응답 길이와 속도를 고려한 상한)
export const MAX_DAYS_CAP = 14;

// "500g", "1.5kg", "5개입", "1000ml" 같은 문자열을 숫자 + 단위로 나누기
export function parseAmount(text: string | null | undefined): { amount: number; unit: string } {
  if (!text) return { amount: 1, unit: "개" };
  const m = text
    .replace(/,/g, "")
    .match(/([\d.]+)\s*(kg|g|ml|l|L|개입|개|팩|봉지|봉|장|병|캔|구|입|매|모|단|줄)?/);
  if (!m) return { amount: 1, unit: "개" };
  let amount = parseFloat(m[1]);
  let unit = m[2] ?? "개";
  if (unit === "kg") {
    amount *= 1000;
    unit = "g";
  }
  if (unit === "l" || unit === "L") {
    amount *= 1000;
    unit = "ml";
  }
  if (["개입", "입", "구", "매", "봉", "봉지"].includes(unit)) unit = "개";
  return { amount: Number.isFinite(amount) && amount > 0 ? amount : 1, unit };
}

// 영수증 분석 결과 → 식단용 재료 목록 (간식·비식품 제외)
export function toIngredients(items: ReceiptItem[]): Ingredient[] {
  return items
    .filter((it) => it.meal_role === "main" || it.meal_role === "side" || it.meal_role === "seasoning")
    .map((it) => {
      const { amount, unit } = parseAmount(it.amount);
      const qty = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
      return {
        id: it.id,
        raw_name: it.raw_name,
        name: it.name,
        meal_role: it.meal_role as Ingredient["meal_role"],
        amount: Math.round(amount * qty * 10) / 10,
        unit,
        storage: it.storage ?? "fridge",
        shelf_life_days: it.shelf_life_days ?? 7,
        servings: it.servings == null ? null : it.servings * qty,
        confidence: it.confidence,
      };
    });
}

// Max 일수 = min(가장 긴 보관일수, 재료 양으로 버틸 수 있는 일수, 상한)
// 양 기준: 주재료로 하루 2끼(점심·저녁)를 채운다고 가정 (아침은 곁들임·간단식), 인원 수만큼 더 필요
export function computeMaxDays(ings: Ingredient[], people = 1): { max: number; byShelf: number; byQuantity: number } {
  const foods = ings.filter((i) => i.meal_role !== "seasoning");
  if (foods.length === 0) return { max: 1, byShelf: 1, byQuantity: 1 };
  const byShelf = Math.max(1, ...foods.map((i) => i.shelf_life_days || 1));
  const mainServings = ings
    .filter((i) => i.meal_role === "main")
    .reduce((s, i) => s + (i.servings ?? 1), 0);
  const byQuantity = Math.max(1, Math.ceil(mainServings / (2 * Math.max(1, people))));
  return { max: Math.max(1, Math.min(MAX_DAYS_CAP, byShelf, byQuantity)), byShelf, byQuantity };
}

// 재료 목록을 비교용 문자열로 (식단을 만든 뒤 재료를 바꿨는지 확인)
export function ingredientsKey(ings: Ingredient[]): string {
  return JSON.stringify(ings.map((i) => [i.id, i.name, i.amount, i.unit, i.meal_role, i.storage, i.shelf_life_days]));
}
