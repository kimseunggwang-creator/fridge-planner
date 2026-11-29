"use client";

import { useState } from "react";
import PrivacySheet from "./PrivacySheet";
import ConsentChecks, { NO_CHECKS, requiredOk, type Checks } from "./ConsentChecks";

// 동의 기록이 없을 때(관리자 등록 계정의 첫 로그인, 처리방침 변경 후) 보여주는 동의 화면
// 회원가입한 사람은 가입 화면에서 이미 동의함
export default function ConsentScreen({
  name,
  onAgree,
  onDecline,
}: {
  name: string;
  onAgree: (health: boolean) => void;
  onDecline: () => void;
}) {
  const [c, setC] = useState<Checks>(NO_CHECKS);
  const [showPolicy, setShowPolicy] = useState(false);
  const ok = requiredOk(c);

  return (
    <div className="screen-enter mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="text-2xl font-bold leading-snug">
        {name}님, 반가워요 👋
        <br />
        시작하기 전에 동의가 필요해요
      </h1>
      <p className="mb-6 mt-2 text-sm text-gray-500">영수증 사진을 AI로 분석하려면 아래 내용에 동의해 주세요.</p>

      <ConsentChecks value={c} onChange={setC} onShowPolicy={() => setShowPolicy(true)} />

      <div className="mt-auto pt-6">
        <button
          onClick={() => onAgree(c.health)}
          disabled={!ok}
          className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
        >
          {ok ? "동의하고 시작하기" : "필수 항목에 동의해 주세요"}
        </button>
        <button onClick={onDecline} className="mt-3 w-full py-2 text-sm text-gray-500">
          동의하지 않고 로그아웃
        </button>
      </div>

      {showPolicy && <PrivacySheet onClose={() => setShowPolicy(false)} />}
    </div>
  );
}
