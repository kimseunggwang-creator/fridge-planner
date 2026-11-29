"use client";

import { useMemo, useRef, useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";
import { checkFeasibility, computeMaxDays, ingredientsKey, itemToIngredient, type Ingredient } from "@/lib/ingredients";
import { findAvoidWord, type Settings } from "@/lib/settings";
import { fridgeToIngredients, type FridgeItem } from "@/lib/fridge";
import { errorText, isAbort, postForm, resizeImage } from "@/lib/client";
import SettingsCard from "./SettingsCard";
import { useElapsed, waitMessage } from "./useElapsed";

const ROLE_LABEL: Record<Ingredient["meal_role"], string> = { main: "주재료", side: "곁들임", seasoning: "양념" };
const STORAGE_LABEL: Record<Ingredient["storage"], string> = { fridge: "냉장", freezer: "냉동", room: "상온" };

type Props = {
  receipt: ReceiptResult;
  ingredients: Ingredient[];
  onChange: (next: Ingredient[]) => void;
  onGenerate: (days: number) => void;
  onCancel: () => void;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  loading: boolean;
  loadingText: string;
  error: string | null;
  onRetake: () => void;
  onViewPlan?: () => void; // 이미 만든 식단이 있으면 바로 보기
  planIngredientsKey?: string | null; // 그 식단을 만들 때 쓴 재료
  allergyAllowed: boolean; // [선택] 건강정보 동의 여부
  onEnableAllergy: () => void;
};

export default function EditStep(props: Props) {
  const { receipt, ingredients, onChange, onGenerate, onCancel, settings, onSettingsChange, loading, loadingText, error } =
    props;
  const { onRetake, onViewPlan, planIngredientsKey, allergyAllowed, onEnableAllergy } = props;

  // 알레르기·못 먹는 재료는 식단에서 자동 제외
  const usable = useMemo(
    () => ingredients.filter((i) => !findAvoidWord(i.name, settings.avoid)),
    [ingredients, settings.avoid]
  );
  const { max, byShelf, byQuantity } = useMemo(() => computeMaxDays(usable, settings.people), [usable, settings.people]);
  const [days, setDays] = useState(() => Math.min(3, max));
  const safeDays = Math.max(1, Math.min(days, max));

  // 냉장고 사진으로 재료 추가
  const [fridgeLoading, setFridgeLoading] = useState(false);
  const [fridgeMsg, setFridgeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fridgeAbort = useRef<AbortController | null>(null);
  const fridgeSec = useElapsed(fridgeLoading);

  function nextId() {
    return Math.max(0, ...ingredients.map((i) => i.id), ...receipt.items.map((i) => i.id)) + 1;
  }

  function update(id: number, patch: Partial<Ingredient>) {
    onChange(ingredients.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }

  function remove(id: number) {
    onChange(ingredients.filter((i) => i.id !== id));
  }

  function add() {
    onChange([
      ...ingredients,
      {
        id: nextId(),
        raw_name: "직접 추가",
        name: "",
        meal_role: "main",
        amount: 1,
        unit: "개",
        storage: "fridge",
        shelf_life_days: 7,
        servings: 1,
        confidence: "high",
      },
    ]);
  }

  async function addFromPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const controller = new AbortController();
    fridgeAbort.current = controller;
    setFridgeLoading(true);
    setFridgeMsg(null);
    try {
      const form = new FormData();
      form.append("image", await resizeImage(f), "fridge.jpg");
      const { items } = await postForm<{ items: FridgeItem[] }>("/api/fridge", form, controller.signal);
      const added = fridgeToIngredients(items, nextId());
      onChange([...ingredients, ...added]);
      setFridgeMsg({ ok: true, text: `사진에서 재료 ${added.length}개를 찾아 추가했어요. 양과 보관일수를 확인해 주세요.` });
    } catch (err) {
      if (!isAbort(err)) setFridgeMsg({ ok: false, text: errorText(err) });
    } finally {
      setFridgeLoading(false);
      fridgeAbort.current = null;
    }
  }

  // 간식·비식품으로 빠진 품목 (눌러서 재료로 넣을 수 있음)
  const others = receipt.items.filter(
    (it) => (it.meal_role === "snack" || it.meal_role === "none") && !ingredients.some((i) => i.id === it.id)
  );
  const feasible = useMemo(() => checkFeasibility(ingredients, usable), [ingredients, usable]);

  function includeItem(id: number) {
    const it = receipt.items.find((x) => x.id === id);
    if (it) onChange([...ingredients, { ...itemToIngredient(it, "main"), confidence: "low" }]);
  }
  // 식단을 만든 뒤 재료를 바꿨는지 (바꿨으면 다시 만들어야 반영됨)
  const planIsStale = Boolean(onViewPlan && planIngredientsKey && planIngredientsKey !== ingredientsKey(usable));
  const lowCount = ingredients.filter((i) => i.confidence === "low").length;
  const hasBlankName = ingredients.some((i) => !i.name.trim());

  return (
    <div className="space-y-5">
      {onViewPlan && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-green-50 p-3 text-sm">
          <span className="text-green-900">
            📋 이 재료로 만든 식단이 있어요
            {planIsStale && <span className="block text-xs text-orange-600">재료를 바꿨어요. 다시 만들어야 반영돼요.</span>}
          </span>
          <button onClick={onViewPlan} className="shrink-0 rounded-xl bg-green-600 px-3 py-2 font-semibold text-white">
            식단표 보기
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <div className="flex justify-between text-gray-500">
          <span>{receipt.date ?? "날짜 알 수 없음"}</span>
          <span>{receipt.store ?? "매장 알 수 없음"}</span>
        </div>
        <p className="mt-1 text-xl font-bold">합계 {receipt.total.toLocaleString()}원</p>
        {!receipt.check.matches && (
          <p className="mt-2 text-orange-600">
            ⚠️ 품목 합계({receipt.check.items_sum.toLocaleString()}원)가 영수증 합계와 달라요. AI가 잘못 읽은 품목이 있을 수 있어요.
          </p>
        )}
        <div className="mt-2 flex items-center justify-between text-xs text-gray-400">
          <span>{receipt.fromCache ? "⚡ 같은 사진이라 저장된 분석 결과를 바로 불러왔어요." : "가계부에 자동으로 저장됐어요."}</span>
          <button onClick={onRetake} className="shrink-0 text-gray-500 underline">
            다시 찍기
          </button>
        </div>
      </div>

      <section>
        <div className="mb-2 flex items-end justify-between">
          <h2 className="font-bold">🥬 식단에 쓸 재료 ({ingredients.length})</h2>
          {lowCount > 0 && <span className="text-xs text-yellow-700">노란 칸 {lowCount}개는 확인해 주세요</span>}
        </div>
        <p className="mb-3 text-xs text-gray-500">AI가 읽은 값이에요. 틀린 부분은 직접 고쳐 주세요. (양·보관일수는 추정치)</p>

        {!feasible.ok && (
          <div className="mb-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm" role="alert">
            <p className="font-bold text-red-700">🚫 이대로는 식단을 만들 수 없어요</p>
            <p className="mt-1 text-red-700">{feasible.reason}</p>
            <p className="mt-2 text-xs text-red-600">
              아래에서 재료를 직접 추가하거나, 냉장고 사진을 찍거나,
              {others.length > 0 ? " 빠진 품목을 눌러 재료로 넣어 주세요." : " 다른 영수증을 찍어 주세요."}
            </p>
          </div>
        )}

        <ul className="space-y-3">
          {ingredients.map((i) => {
            const avoidWord = findAvoidWord(i.name, settings.avoid);
            return (
              <li
                key={i.id}
                className={`rounded-xl border p-3 text-sm ${
                  avoidWord
                    ? "border-red-300 bg-red-50"
                    : i.confidence === "low"
                      ? "border-yellow-400 bg-yellow-50"
                      : "border-gray-200 bg-white"
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    value={i.name}
                    placeholder="재료 이름"
                    aria-label="재료 이름"
                    onChange={(e) => update(i.id, { name: e.target.value, confidence: "high" })}
                    className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 font-semibold"
                  />
                  <button onClick={() => remove(i.id)} className="rounded-lg px-2 py-1.5 text-gray-400" aria-label={`${i.name} 삭제`}>
                    ✕
                  </button>
                </div>
                {i.confidence === "low" && (
                  <p className="mt-1 text-xs text-yellow-700">
                    {i.raw_name === "냉장고 사진" ? "사진에서 추정한 재료예요" : `영수증 표기: “${i.raw_name}”`}
                  </p>
                )}
                {i.raw_name === "냉장고 사진" && i.confidence !== "low" && (
                  <p className="mt-1 text-xs text-gray-400">냉장고 사진에서 추가</p>
                )}
                {avoidWord && (
                  <p className="mt-1 text-xs font-semibold text-red-600">⚠️ 제외 재료({avoidWord})라서 식단에서 빠져요</p>
                )}

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      aria-label="양"
                      value={i.amount}
                      onChange={(e) => update(i.id, { amount: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5"
                    />
                    <input
                      value={i.unit}
                      aria-label="단위"
                      onChange={(e) => update(i.id, { unit: e.target.value })}
                      className="w-12 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-center"
                    />
                  </label>
                  <select
                    value={i.meal_role}
                    aria-label="역할"
                    onChange={(e) => update(i.id, { meal_role: e.target.value as Ingredient["meal_role"] })}
                    className="rounded-lg border border-gray-200 bg-white px-2 py-1.5"
                  >
                    {Object.entries(ROLE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    value={i.storage}
                    aria-label="보관 방법"
                    onChange={(e) => update(i.id, { storage: e.target.value as Ingredient["storage"] })}
                    className="rounded-lg border border-gray-200 bg-white px-2 py-1.5"
                  >
                    {Object.entries(STORAGE_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      aria-label="보관일수"
                      value={i.shelf_life_days}
                      onChange={(e) => update(i.id, { shelf_life_days: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5"
                    />
                    <span className="shrink-0 text-gray-500">일 보관</span>
                  </label>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <button onClick={add} className="rounded-xl border border-dashed border-gray-300 py-2.5 text-gray-600">
            + 직접 추가
          </button>
          <label
            className={`cursor-pointer rounded-xl border border-dashed py-2.5 text-center ${
              fridgeLoading ? "border-gray-200 text-gray-300" : "border-green-500 text-green-700"
            }`}
          >
            📷 냉장고 사진으로 추가
            <input type="file" accept="image/*" className="hidden" onChange={addFromPhoto} disabled={fridgeLoading} />
          </label>
        </div>
        {fridgeLoading && (
          <p className="mt-2 text-xs text-gray-500">
            {waitMessage("fridge", fridgeSec)}{" "}
            <button onClick={() => fridgeAbort.current?.abort()} className="underline">
              취소
            </button>
          </p>
        )}
        {fridgeMsg && (
          <p className={`mt-2 rounded-lg p-2 text-xs ${fridgeMsg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-600"}`}>
            {fridgeMsg.text}
          </p>
        )}

        {others.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-gray-500">간식·음료·비식품이라 뺐어요. 요리에 쓸 거면 눌러서 넣으세요.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {others.map((o) => (
                <button
                  key={o.id}
                  onClick={() => includeItem(o.id)}
                  className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700"
                >
                  + {o.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <SettingsCard
        settings={settings}
        onChange={onSettingsChange}
        allergyAllowed={allergyAllowed}
        onEnableAllergy={onEnableAllergy}
      />

      {feasible.ok && (
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">📅 기간 선택</h2>
          <span className="text-2xl font-bold text-green-700">{safeDays}일</span>
        </div>
        <input
          type="range"
          min={1}
          max={max}
          value={safeDays}
          aria-label="식단 기간"
          onChange={(e) => setDays(Number(e.target.value))}
          className="mt-3 w-full accent-green-600"
          disabled={max === 1}
        />
        <div className="flex justify-between text-xs text-gray-400">
          <span>1일</span>
          <span>Max {max}일</span>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          Max는 재료 양(약 {byQuantity}일분)과 가장 긴 보관일수({byShelf}일) 중 짧은 쪽으로 정해져요. (최대 14일)
        </p>
        {feasible.warning && <p className="mt-2 rounded-lg bg-yellow-50 p-2 text-xs text-yellow-800">💡 {feasible.warning}</p>}
      </section>
      )}

      <button
        onClick={() => onGenerate(safeDays)}
        disabled={loading || !feasible.ok || hasBlankName}
        className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
      >
        {loading ? loadingText : feasible.ok ? `${safeDays}일 식단 만들기` : "🚫 식단을 만들 수 없어요"}
      </button>
      {!loading && !feasible.ok && <p className="text-center text-xs text-red-600">{feasible.reason}</p>}
      {loading && (
        <button onClick={onCancel} className="w-full text-sm text-gray-500 underline">
          취소
        </button>
      )}
      {!loading && hasBlankName && <p className="text-center text-xs text-orange-600">이름이 빈 재료가 있어요. 이름을 쓰거나 삭제해 주세요.</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
