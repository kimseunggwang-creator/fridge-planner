"use client";

import { mealKey } from "@/lib/plan";
import type { SavedPlan } from "@/lib/plans";

type Props = { plans: SavedPlan[]; onOpen: (id: string) => void };

// "내 식단" 목록: 만든 식단이 자동으로 쌓임
export default function SavedPlans({ plans, onOpen }: Props) {
  if (plans.length === 0) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
          <div className="text-4xl">📋</div>
          <p className="mt-2">아직 저장된 식단이 없어요.</p>
          <p>식단을 만들면 여기에 자동으로 저장돼요.</p>
        </div>
        <StorageNote />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {plans.map((p) => {
          const r = p.result;
          const total = r.plan.days.reduce((s, d) => s + d.meals.length, 0);
          const done = r.plan.days.reduce(
            (s, d) => s + d.meals.filter((m) => p.cooked.includes(mealKey(d.day, m.meal_type))).length,
            0
          );
          const firstMenus = r.plan.days[0]?.meals.map((m) => m.menu).slice(0, 2).join(", ");
          return (
            <li key={p.id}>
              <button onClick={() => onOpen(p.id)} className="w-full rounded-2xl bg-white p-4 text-left shadow-sm active:bg-gray-50">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{p.title}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${done === total && total > 0 ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                    완료 {done}/{total}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {r.days}일 · {r.settings.people}명{r.settings.skipBreakfast ? " · 아침 생략" : ""} ·{" "}
                  {new Date(p.createdAt).toLocaleDateString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  {p.importKey ? " · 링크로 받음" : ""}
                </p>
                {firstMenus && <p className="mt-1 line-clamp-1 text-xs text-gray-400">1일차: {firstMenus}…</p>}
              </button>
            </li>
          );
        })}
      </ul>
      <StorageNote />
    </div>
  );
}

function StorageNote() {
  return (
    <p className="rounded-xl bg-gray-100 p-3 text-xs leading-relaxed text-gray-500">
      💾 식단은 이 기기의 이 브라우저에만 저장돼요. 사파리와 홈 화면 앱, 폰과 노트북은 저장 공간이 따로라서, 다른 곳에서 보려면
      식단 화면의 <b>🔗 공유</b>로 링크를 만들어 열어 주세요. (최근 20개까지 보관)
    </p>
  );
}
