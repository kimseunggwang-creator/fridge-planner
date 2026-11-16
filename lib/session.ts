import type { ReceiptResult } from "./receipt";
import type { Ingredient } from "./ingredients";
import type { PlanResult } from "./plan";
import type { Recipe } from "./recipe";

// 새로고침하거나 앱을 다시 열어도 작업이 이어지도록 이 기기에 저장
export type Session = {
  step: "capture" | "edit" | "plan";
  receipt: ReceiptResult | null;
  ingredients: Ingredient[];
  planResult: PlanResult | null;
  currentPlanId?: string | null; // "내 식단"에 저장된 같은 식단의 id
};

const SESSION_KEY = "fridge-planner-session";
const RECIPE_KEY = "fridge-planner-recipes";

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s || !["capture", "edit", "plan"].includes(s.step)) return null;
    // 저장된 식단이 옛 버전 형식이면 식단만 버림
    if (s.planResult && !s.planResult.settings) s.planResult = null;
    if (s.step === "plan" && !s.planResult) s.step = s.receipt ? "edit" : "capture";
    if (s.step === "edit" && !s.receipt) s.step = "capture";
    return { ...s, ingredients: Array.isArray(s.ingredients) ? s.ingredients : [] };
  } catch {
    return null;
  }
}

export function saveSession(s: Session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // 저장 공간 부족 등은 무시
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // 무시
  }
}

// 레시피 저장 (최근 150개까지)
export function loadRecipe(key: string): Recipe | null {
  try {
    const all = JSON.parse(localStorage.getItem(RECIPE_KEY) ?? "{}") as Record<string, Recipe>;
    return all[key] ?? null;
  } catch {
    return null;
  }
}

export function saveRecipe(key: string, recipe: Recipe) {
  try {
    const all = JSON.parse(localStorage.getItem(RECIPE_KEY) ?? "{}") as Record<string, Recipe>;
    all[key] = recipe;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 150))) delete all[k];
    localStorage.setItem(RECIPE_KEY, JSON.stringify(all));
  } catch {
    // 무시
  }
}
