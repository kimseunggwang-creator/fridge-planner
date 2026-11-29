"use client";

import { useState } from "react";
import PrivacySheet, { COLLECT_ROWS, HEALTH_ROWS, OVERSEAS_ROWS, Table } from "./PrivacySheet";

type Checks = { age14: boolean; required: boolean; overseas: boolean; health: boolean };

// 처음 로그인했을 때 개인정보 수집·이용 동의 (필수와 선택을 나눠서 받음)
export default function ConsentScreen({
  name,
  onAgree,
  onDecline,
}: {
  name: string;
  onAgree: (health: boolean) => void;
  onDecline: () => void;
}) {
  const [c, setC] = useState<Checks>({ age14: false, required: false, overseas: false, health: false });
  const [open, setOpen] = useState<keyof Checks | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);
  const all = c.age14 && c.required && c.overseas && c.health;
  const requiredOk = c.age14 && c.required && c.overseas;

  function toggleAll() {
    const v = !all;
    setC({ age14: v, required: v, overseas: v, health: v });
  }

  const items: { key: keyof Checks; label: string; tag: "필수" | "선택"; detail?: React.ReactNode }[] = [
    { key: "age14", label: "만 14세 이상입니다", tag: "필수" },
    {
      key: "required",
      label: "개인정보 수집·이용 동의",
      tag: "필수",
      detail: <Table head={["항목", "목적", "보유 기간"]} rows={COLLECT_ROWS} />,
    },
    {
      key: "overseas",
      label: "AI 분석을 위한 개인정보 국외 이전 동의",
      tag: "필수",
      detail: <Table head={["구분", "내용"]} rows={OVERSEAS_ROWS} />,
    },
    {
      key: "health",
      label: "건강정보(알레르기·못 먹는 재료) 수집·이용 동의",
      tag: "선택",
      detail: <Table head={["항목", "목적", "보유 기간"]} rows={HEALTH_ROWS} />,
    },
  ];

  return (
    <div className="screen-enter mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-bold leading-snug">
        {name}님, 반가워요 👋
        <br />
        시작하기 전에 동의가 필요해요
      </h1>
      <p className="mt-2 text-sm text-gray-500">영수증 사진을 AI로 분석하려면 아래 내용에 동의해 주세요.</p>

      <button
        onClick={toggleAll}
        className={`mt-6 flex w-full items-center gap-3 rounded-2xl border-2 p-4 text-left font-semibold ${
          all ? "border-green-600 bg-green-50" : "border-gray-200 bg-white"
        }`}
      >
        <CheckIcon on={all} />
        전체 동의 (선택 항목 포함)
      </button>

      <ul className="mt-3 space-y-1">
        {items.map((it) => (
          <li key={it.key} className="rounded-2xl bg-white px-3 py-2">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setC({ ...c, [it.key]: !c[it.key] })}
                className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left text-sm"
                aria-pressed={c[it.key]}
              >
                <CheckIcon on={c[it.key]} />
                <span>
                  <span className={it.tag === "필수" ? "text-green-700" : "text-gray-400"}>[{it.tag}]</span> {it.label}
                </span>
              </button>
              {it.detail && (
                <button onClick={() => setOpen(open === it.key ? null : it.key)} className="shrink-0 px-1 text-xs text-gray-400">
                  {open === it.key ? "접기" : "보기"}
                </button>
              )}
            </div>
            {open === it.key && it.detail}
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-2xl bg-gray-100 p-3 text-xs leading-relaxed text-gray-600">
        동의를 거부할 권리가 있어요. 필수 항목에 동의하지 않으면 AI 분석을 쓸 수 없어 서비스를 이용할 수 없고, 선택 항목에 동의하지
        않으면 알레르기 제외 기능만 쓸 수 없어요. 동의는 ‘내 정보’에서 언제든 철회할 수 있어요.
        <button onClick={() => setShowPolicy(true)} className="mt-1 block font-semibold text-gray-700 underline">
          개인정보 처리방침 전문 보기
        </button>
      </div>

      <div className="mt-auto pt-6">
        <button
          onClick={() => onAgree(c.health)}
          disabled={!requiredOk}
          className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
        >
          {requiredOk ? "동의하고 시작하기" : "필수 항목에 동의해 주세요"}
        </button>
        <button onClick={onDecline} className="mt-3 w-full py-2 text-sm text-gray-500">
          동의하지 않고 로그아웃
        </button>
      </div>

      {showPolicy && <PrivacySheet onClose={() => setShowPolicy(false)} />}
    </div>
  );
}

function CheckIcon({ on }: { on: boolean }) {
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
        on ? "bg-green-600 text-white" : "border-2 border-gray-300 text-transparent"
      }`}
      aria-hidden
    >
      ✓
    </span>
  );
}
