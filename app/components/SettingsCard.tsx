"use client";

import { useState } from "react";
import type { Settings } from "@/lib/settings";

const QUICK_AVOID = ["우유", "계란", "땅콩", "새우", "꽃게", "밀가루", "대두", "견과", "돼지고기", "오이"];

type Props = {
  settings: Settings;
  onChange: (s: Settings) => void;
  allergyAllowed: boolean; // [선택] 건강정보 동의를 했을 때만 알레르기 입력 가능
  onEnableAllergy: () => void;
};

export default function SettingsCard({ settings, onChange, allergyAllowed, onEnableAllergy }: Props) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");

  function addAvoid(w: string) {
    const v = w.trim();
    if (!v || settings.avoid.includes(v)) return;
    onChange({ ...settings, avoid: [...settings.avoid, v] });
    setWord("");
  }

  const summary = [
    `${settings.people}명`,
    settings.skipBreakfast ? "아침 생략" : "하루 3끼",
    settings.targetKcal ? `하루 ${settings.targetKcal}kcal` : null,
    settings.avoid.length ? `제외 ${settings.avoid.length}개` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between">
        <span className="font-bold">⚙️ 식단 설정</span>
        <span className="text-sm text-gray-500">
          {summary} {open ? "▲" : "▼"}
        </span>
      </button>

      {open && (
        <div className="mt-4 space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span>인원</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => onChange({ ...settings, people: Math.max(1, settings.people - 1) })}
                className="h-8 w-8 rounded-full bg-gray-100"
              >
                −
              </button>
              <span className="w-8 text-center font-semibold">{settings.people}명</span>
              <button
                onClick={() => onChange({ ...settings, people: Math.min(6, settings.people + 1) })}
                className="h-8 w-8 rounded-full bg-gray-100"
              >
                +
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between">
            <span>아침 생략 (점심·저녁만)</span>
            <input
              type="checkbox"
              checked={settings.skipBreakfast}
              onChange={(e) => onChange({ ...settings, skipBreakfast: e.target.checked })}
              className="h-5 w-5 accent-green-600"
            />
          </label>

          <label className="flex items-center justify-between gap-3">
            <span className="shrink-0">1인 하루 목표 칼로리</span>
            <span className="flex items-center gap-1">
              <input
                type="number"
                inputMode="numeric"
                placeholder="선택"
                value={settings.targetKcal ?? ""}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChange({ ...settings, targetKcal: e.target.value === "" ? null : v });
                }}
                onBlur={() => {
                  const v = settings.targetKcal;
                  if (v != null && (v < 800 || v > 5000)) onChange({ ...settings, targetKcal: null });
                }}
                className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-right"
              />
              <span className="text-gray-500">kcal</span>
            </span>
          </label>

          {!allergyAllowed ? (
            <div className="rounded-xl bg-gray-50 p-3">
              <p>알레르기·못 먹는 재료 🔒</p>
              <p className="mt-1 text-xs text-gray-500">
                알레르기는 건강정보라서 [선택] 동의를 해야 저장하고 식단에서 뺄 수 있어요. 동의하지 않아도 다른 기능은 그대로 쓸 수 있어요.
              </p>
              <button onClick={onEnableAllergy} className="mt-2 rounded-lg bg-gray-800 px-3 py-1.5 text-xs text-white">
                동의하고 사용하기
              </button>
            </div>
          ) : (
          <div>
            <p>알레르기·못 먹는 재료</p>
            <div className="mt-2 flex gap-2">
              <input
                value={word}
                placeholder="예: 땅콩"
                onChange={(e) => setWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addAvoid(word);
                }}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1.5"
              />
              <button onClick={() => addAvoid(word)} className="rounded-lg bg-gray-800 px-3 text-white">
                추가
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AVOID.filter((q) => !settings.avoid.includes(q)).map((q) => (
                <button key={q} onClick={() => addAvoid(q)} className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-500">
                  + {q}
                </button>
              ))}
            </div>
            {settings.avoid.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {settings.avoid.map((a) => (
                  <button
                    key={a}
                    onClick={() => onChange({ ...settings, avoid: settings.avoid.filter((x) => x !== a) })}
                    className="rounded-full bg-red-50 px-2.5 py-1 text-xs text-red-700"
                  >
                    {a} ✕
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-gray-400">
              AI에게 제외를 요청하고, 결과에 들어갔는지 앱이 다시 검사해요. 가공식품 속 성분은 포장지를 꼭 확인하세요.
            </p>
          </div>
          )}
        </div>
      )}
    </section>
  );
}
