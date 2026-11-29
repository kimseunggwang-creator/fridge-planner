"use client";

import { useEffect, useState } from "react";
import { MEAL_LABEL, isValidationOk, mealKey, mealTypes, type Meal, type PlanResult } from "@/lib/plan";
import type { Recipe } from "@/lib/recipe";
import type { Settings } from "@/lib/settings";
import { errorText, postJson } from "@/lib/client";
import { loadRecipe, saveRecipe } from "@/lib/session";
import { useElapsed, waitMessage } from "./useElapsed";

type Props = {
  data: PlanResult;
  title?: string;
  cooked: string[];
  recipes: Record<string, Recipe>;
  onToggleCooked?: (key: string) => void;
  onRecipeLoaded?: (key: string, recipe: Recipe) => void;
  onShare?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
  onBack: () => void;
  backLabel: string;
  onRegenerate?: () => void;
  onCancel?: () => void;
  regenerating?: boolean;
  loadingText?: string;
  savedNote?: string | null;
  onReport?: (target: string) => void; // 부적절한 AI 답변 신고
};

export default function PlanView(props: Props) {
  const { data, title, cooked, recipes, onToggleCooked, onRecipeLoaded, onShare, onRename, onDelete } = props;
  const { onBack, backLabel, onRegenerate, onCancel, regenerating, loadingText, savedNote, onReport } = props;
  const { plan, validation, attempts, settings } = data;
  const types = mealTypes(settings);
  const [selected, setSelected] = useState<{ day: number; meal: Meal } | null>(null);

  const missing = Array.from(
    new Set(plan.days.flatMap((d) => d.meals.flatMap((m) => m.missing_ingredients)).filter(Boolean))
  );
  const leftovers = validation.rows.filter((r) => r.left > 0 && r.problem !== "overuse");
  const avgKcal = validation.dailyKcal.length
    ? Math.round(validation.dailyKcal.reduce((a, b) => a + b, 0) / validation.dailyKcal.length)
    : 0;
  const totalMeals = plan.days.reduce((s, d) => s + d.meals.length, 0);
  const cookedCount = plan.days.reduce(
    (s, d) => s + d.meals.filter((m) => cooked.includes(mealKey(d.day, m.meal_type))).length,
    0
  );
  const gridStyle = { gridTemplateColumns: `3rem repeat(${types.length}, minmax(0, 1fr))` };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="text-sm text-gray-500">
          ← {backLabel}
        </button>
        <div className="flex items-center gap-3 text-sm">
          {onShare && (
            <button onClick={onShare} className="text-gray-600">
              🔗 공유
            </button>
          )}
          {onRegenerate &&
            (regenerating ? (
              <button onClick={onCancel} className="text-gray-500 underline">
                취소
              </button>
            ) : (
              <button onClick={onRegenerate} className="text-green-700">
                ↻ 다시 짜기
              </button>
            ))}
        </div>
      </div>
      {regenerating && <p className="rounded-xl bg-green-50 p-3 text-center text-sm text-green-800">{loadingText}</p>}
      {savedNote && <p className="text-xs text-green-700">{savedNote}</p>}

      <section>
        <div className="mb-1 flex items-start justify-between gap-2">
          <h2 className="font-bold">
            🍽️ {title ?? `${plan.days.length}일 식단표`}
            {onRename && (
              <button onClick={onRename} className="ml-1 text-sm text-gray-400" aria-label="이름 바꾸기">
                ✏️
              </button>
            )}
          </h2>
          <span className="shrink-0 text-xs text-gray-500">
            완료 {cookedCount}/{totalMeals}
          </span>
        </div>
        <p className="mb-3 text-xs text-gray-500">
          {settings.people}명 · 칸을 누르면 레시피 · 1인 하루 평균 약 {avgKcal.toLocaleString()}kcal
          {settings.targetKcal ? ` (목표 ${settings.targetKcal.toLocaleString()})` : ""}
        </p>

        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="grid border-b bg-gray-50 text-center text-xs font-semibold text-gray-500" style={gridStyle}>
            <div className="py-2" />
            {types.map((t) => (
              <div key={t} className="py-2">
                {MEAL_LABEL[t]}
              </div>
            ))}
          </div>
          {plan.days.map((d, idx) => {
            const warn = validation.kcalWarnings.includes(d.day);
            return (
              <div key={d.day} className="grid border-b last:border-b-0" style={gridStyle}>
                <div className="flex flex-col items-center justify-center bg-gray-50 text-xs text-gray-500">
                  <span className="font-bold text-gray-700">{d.day}일</span>
                  <span className={warn ? "font-semibold text-orange-500" : ""}>
                    {(validation.dailyKcal[idx] ?? 0).toLocaleString()}
                  </span>
                  <span>kcal</span>
                </div>
                {types.map((t) => {
                  const meal = d.meals.find((m) => m.meal_type === t);
                  const hit = validation.avoidHits.find((h) => h.day === d.day && h.meal_type === t);
                  const done = cooked.includes(mealKey(d.day, t));
                  return (
                    <button
                      key={t}
                      disabled={!meal}
                      onClick={() => meal && setSelected({ day: d.day, meal })}
                      className={`min-h-20 border-l p-2 text-left text-xs active:bg-green-50 ${hit ? "bg-red-50" : done ? "bg-green-50/60" : ""}`}
                    >
                      {meal ? (
                        <>
                          <div className={`line-clamp-3 font-semibold leading-snug ${done ? "text-gray-400 line-through" : "text-gray-800"}`}>
                            {done && "✅ "}
                            {meal.menu}
                          </div>
                          <div className="mt-1 text-gray-400">{meal.estimated_kcal}kcal</div>
                          {hit && <div className="font-semibold text-red-600">⚠️ {hit.word}</div>}
                          {meal.missing_ingredients.length > 0 && !done && <div className="text-orange-500">+ 장보기</div>}
                        </>
                      ) : (
                        <span className="text-gray-300">-</span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <h2 className="mb-2 font-bold">🧪 AI 식단 검증 결과</h2>
        <ul className="space-y-1.5">
          {attempts.map((a) => {
            const issues = [
              ...a.problems.map((p) =>
                p.problem === "leftover"
                  ? `${p.name} ${Math.round((p.total - p.used) * 10) / 10}${p.unit} 남음`
                  : `${p.name} ${Math.round((p.used - p.total) * 10) / 10}${p.unit} 초과`
              ),
              ...a.avoidHits.map((h) => `${h.day}일 ${MEAL_LABEL[h.meal_type]}에 ${h.word} 포함`),
              ...(a.missingMeals > 0 ? [`빈 끼니 ${a.missingMeals}개`] : []),
            ];
            const isLast = a.attempt === attempts.length;
            return (
              <li key={a.attempt} className="flex gap-2">
                <span className="w-16 shrink-0 text-gray-400">
                  {a.attempt}차 {a.seconds ? `${a.seconds}초` : ""}
                </span>
                {a.error ? (
                  <span className="text-orange-600">재요청 실패({a.error}) → 앞선 결과를 보여줘요</span>
                ) : a.invalidJson ? (
                  <span className="text-orange-600">AI 응답 형식 오류{isLast ? "" : " → 자동 재요청"}</span>
                ) : issues.length === 0 ? (
                  <span className="text-green-700">
                    ✅ 냉장 재료 모두 사용 · 양 초과 없음{settings.avoid.length ? " · 제외 재료 없음" : ""}
                  </span>
                ) : (
                  <span className="text-orange-600">
                    {issues.join(", ")}
                    {isLast ? "" : " → AI에게 자동 재요청"}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {!isValidationOk(validation) && (
          <p className="mt-2 rounded-lg bg-orange-50 p-2 text-xs text-orange-700">
            재요청 후에도 문제가 남았어요. {validation.avoidHits.length > 0 ? "빨간 칸 메뉴는 드시지 말고 " : ""}
            {onRegenerate ? "‘다시 짜기’를 눌러 주세요. " : ""}남는 냉장 재료는 냉동 보관을 권해요.
          </p>
        )}
        {validation.kcalWarnings.length > 0 && (
          <p className="mt-2 text-xs text-orange-600">{validation.kcalWarnings.join(", ")}일차는 목표 칼로리와 25% 이상 차이 나요.</p>
        )}
        <p className="mt-2 text-xs text-gray-400">AI가 짠 식단을 앱이 직접 계산해서 확인한 결과예요.</p>
      </section>

      {leftovers.length > 0 && (
        <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
          <h2 className="mb-2 font-bold">📦 기간 후 남는 재료</h2>
          <ul className="space-y-1 text-gray-600">
            {leftovers.map((r) => (
              <li key={r.id} className="flex justify-between">
                <span>
                  {r.name}{" "}
                  <span className="text-gray-400">
                    ({r.storage === "fridge" ? "냉장" : r.storage === "freezer" ? "냉동" : "상온"})
                  </span>
                </span>
                <span>
                  {r.left}
                  {r.unit}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {missing.length > 0 && (
        <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold">🛒 추가로 사야 할 재료</h2>
            <CopyButton text={missing.join("\n")} />
          </div>
          <p className="text-gray-600">{missing.join(", ")}</p>
        </section>
      )}

      {onDelete && (
        <button onClick={onDelete} className="w-full rounded-2xl border border-red-200 py-3 text-sm text-red-600">
          🗑 이 식단 삭제
        </button>
      )}

      <p className="text-center text-xs text-gray-400">칼로리·보관일수는 AI 추정치예요. 알레르기가 있다면 재료를 꼭 확인하세요.</p>
      {onReport && (
        <button onClick={() => onReport(title ?? "식단표")} className="mx-auto block text-xs text-gray-400 underline">
          🚩 AI 답변이 이상하면 신고하기
        </button>
      )}

      {selected && (
        <RecipeSheet
          day={selected.day}
          meal={selected.meal}
          settings={settings}
          initial={recipes[mealKey(selected.day, selected.meal.meal_type)] ?? null}
          cooked={cooked.includes(mealKey(selected.day, selected.meal.meal_type))}
          onToggleCooked={onToggleCooked ? () => onToggleCooked(mealKey(selected.day, selected.meal.meal_type)) : undefined}
          onLoaded={(r) => onRecipeLoaded?.(mealKey(selected.day, selected.meal.meal_type), r)}
          onClose={() => setSelected(null)}
          onReport={onReport ? () => onReport(`${selected.meal.menu} 레시피`) : undefined}
        />
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          // 복사가 막힌 환경이면 무시
        }
      }}
      className="text-xs text-green-700"
    >
      {done ? "복사됨 ✓" : "목록 복사"}
    </button>
  );
}

// 레시피: ① 이 식단에 보관된 레시피 → ② 기기에 저장된 레시피 → ③ 없으면 AI에게 요청
function RecipeSheet(props: {
  day: number;
  meal: Meal;
  settings: Settings;
  initial: Recipe | null;
  cooked: boolean;
  onToggleCooked?: () => void;
  onLoaded: (r: Recipe) => void;
  onClose: () => void;
  onReport?: () => void;
}) {
  const { day, meal, settings, initial, cooked, onToggleCooked, onLoaded, onClose, onReport } = props;
  const cacheKey = `${settings.people}|${settings.avoid.join(",")}|${meal.menu}|${meal.ingredients
    .map((g) => `${g.name}${g.amount}`)
    .join(",")}`;
  const [recipe, setRecipe] = useState<Recipe | null>(initial);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const sec = useElapsed(loading);

  useEffect(() => {
    if (initial) return;
    const cached = loadRecipe(cacheKey);
    if (cached) {
      setRecipe(cached);
      setLoading(false);
      onLoaded(cached);
      return;
    }
    let cancelled = false;
    postJson<Recipe>("/api/recipe", { meal, settings })
      .then((r) => {
        saveRecipe(cacheKey, r);
        onLoaded(r);
        if (!cancelled) setRecipe(r);
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, retry]);

  function load() {
    setError(null);
    setLoading(true);
    setRetry((n) => n + 1);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-10 text-gray-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`${meal.menu} 레시피`}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" />
        <p className="text-xs text-gray-500">
          {day}일차 {MEAL_LABEL[meal.meal_type]} · {settings.people}인분 · {meal.cook_time_min}분 · 1인 {meal.estimated_kcal}kcal
        </p>
        <h3 className="mt-1 text-xl font-bold">{meal.menu}</h3>

        <h4 className="mt-4 text-sm font-semibold">재료 ({settings.people}인분)</h4>
        <ul className="mt-1 space-y-0.5 text-sm text-gray-700">
          {meal.ingredients.map((g, i) => (
            <li key={i}>
              • {g.name} {g.amount}
              {g.unit}
              {g.id == null && <span className="text-gray-400"> (집에 있는 재료)</span>}
            </li>
          ))}
          {meal.missing_ingredients.map((m, i) => (
            <li key={`m${i}`} className="text-orange-600">
              • {m} (장보기 필요)
            </li>
          ))}
        </ul>

        <h4 className="mt-4 text-sm font-semibold">조리 과정</h4>
        {loading && <p className="mt-2 text-sm text-gray-500">{waitMessage("recipe", sec)}</p>}
        {error && (
          <p className="mt-2 text-sm text-red-600">
            {error}{" "}
            <button onClick={load} className="underline">
              다시 시도
            </button>
          </p>
        )}
        {recipe && (
          <>
            {recipe.avoidWarning && (
              <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm font-semibold text-red-700">
                ⚠️ 레시피에 제외 재료 “{recipe.avoidWarning}”이(가) 언급돼요. 해당 재료는 빼고 조리하세요.
              </p>
            )}
            <ol className="mt-2 space-y-2 text-sm leading-relaxed">
              {recipe.steps.map((s, i) => (
                <li key={i} className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-xs text-white">
                    {i + 1}
                  </span>
                  <span>{s.replace(/^\d+[.)]\s*/, "")}</span>
                </li>
              ))}
            </ol>
            {recipe.tip && <p className="mt-3 rounded-lg bg-green-50 p-2 text-sm text-green-800">💡 {recipe.tip}</p>}
          </>
        )}

        {onToggleCooked && (
          <button
            onClick={onToggleCooked}
            className={`mt-6 w-full rounded-2xl py-3 font-semibold ${cooked ? "bg-gray-100 text-gray-600" : "bg-green-600 text-white"}`}
          >
            {cooked ? "요리 완료 취소" : "✅ 요리 완료로 표시"}
          </button>
        )}
        <button onClick={onClose} className="mt-3 w-full rounded-2xl bg-gray-100 py-3 font-semibold">
          닫기
        </button>
        {onReport && recipe && (
          <button onClick={onReport} className="mx-auto mt-3 block text-xs text-gray-400 underline">
            🚩 이 레시피 신고하기
          </button>
        )}
      </div>
    </div>
  );
}
