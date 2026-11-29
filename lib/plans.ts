import type { PlanResult } from "./plan";
import type { Recipe } from "./recipe";
import { sget, sset } from "./storage";

// "내 식단": 만든 식단을 자동으로 모아 두는 목록 (이 기기 브라우저에 저장)
// 새 영수증을 찍거나 다시 짜도 이전 식단이 사라지지 않음
export type SavedPlan = {
  id: string;
  createdAt: number;
  title: string;
  result: PlanResult;
  receipt: { store: string | null; date: string | null; total: number } | null;
  cooked: string[]; // 요리 완료한 칸 (mealKey)
  recipes: Record<string, Recipe>; // 열어 본 레시피 보관 (mealKey → 레시피)
  importKey?: string; // 링크로 받은 식단 중복 방지용
};

const KEY = "fridge-planner-plans";
export const MAX_PLANS = 20;

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function planTitle(result: PlanResult, store: string | null, at = new Date()): string {
  return `${at.getMonth() + 1}월 ${at.getDate()}일 · ${store ?? "내 재료"} · ${result.days}일`;
}

function isValid(p: unknown): p is SavedPlan {
  const x = p as SavedPlan;
  return Boolean(x && typeof x.id === "string" && x.result && Array.isArray(x.result.plan?.days) && x.result.settings);
}

export function loadPlans(): SavedPlan[] {
  try {
    const list = JSON.parse(sget(KEY) ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .filter(isValid)
      .map((p) => ({ ...p, cooked: Array.isArray(p.cooked) ? p.cooked : [], recipes: p.recipes ?? {} }))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

// 저장 공간이 부족하면 오래된 식단부터 지우면서 다시 시도
function write(list: SavedPlan[]): boolean {
  let l = [...list].sort((a, b) => b.createdAt - a.createdAt);
  for (;;) {
    try {
      sset(KEY, JSON.stringify(l));
      return true;
    } catch {
      if (l.length <= 1) return false;
      l = l.slice(0, -1);
    }
  }
}

export type SaveResult = { plan: SavedPlan; list: SavedPlan[]; ok: boolean };

export function addPlan(
  input: Omit<SavedPlan, "id" | "createdAt" | "cooked" | "recipes"> &
    Partial<Pick<SavedPlan, "id" | "createdAt" | "cooked" | "recipes">>
): SaveResult {
  const current = loadPlans();
  if (input.importKey) {
    const dup = current.find((p) => p.importKey === input.importKey);
    if (dup) return { plan: dup, list: current, ok: true };
  }
  const plan: SavedPlan = {
    ...input,
    id: input.id ?? newId(),
    createdAt: input.createdAt ?? Date.now(),
    cooked: input.cooked ?? [],
    recipes: input.recipes ?? {},
  };
  const next = [plan, ...current.filter((p) => p.id !== plan.id)].slice(0, MAX_PLANS);
  const ok = write(next);
  return { plan, list: ok ? loadPlans() : next, ok };
}

// 항상 저장소의 최신 목록을 읽고 고쳐서 저장 (다른 탭에서 바뀐 내용을 덮어쓰지 않도록)
export function updatePlan(id: string, change: (p: SavedPlan) => Partial<SavedPlan>): SavedPlan[] {
  const list = loadPlans();
  const next = list.map((p) => (p.id === id ? { ...p, ...change(p), id: p.id } : p));
  write(next);
  return loadPlans();
}

export function deletePlan(id: string): SavedPlan[] {
  write(loadPlans().filter((p) => p.id !== id));
  return loadPlans();
}

export function toggleCooked(id: string, key: string): SavedPlan[] {
  return updatePlan(id, (p) => ({
    cooked: p.cooked.includes(key) ? p.cooked.filter((k) => k !== key) : [...p.cooked, key],
  }));
}

export function saveRecipeToPlan(id: string, key: string, recipe: Recipe): SavedPlan[] {
  return updatePlan(id, (p) => ({ recipes: { ...p.recipes, [key]: recipe } }));
}

export const PLANS_STORAGE_BASE = KEY; // storageKey()로 감싸서 비교

// 브라우저에 "이 사이트 데이터는 지우지 말아 달라"고 요청 (지원하는 브라우저에서만)
export async function requestPersistentStorage() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // 지원하지 않으면 무시
  }
}
