"use client";

import { useEffect, useState } from "react";

// 분당 사용량 한도에 걸렸을 때: 남은 시간을 보여주고, 시간이 지나면 다시 시도 버튼을 켬
export default function RetryCountdown({ seconds, onRetry }: { seconds: number; onRetry: () => void }) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const start = Date.now();
    setLeft(seconds);
    const t = setInterval(() => {
      const l = Math.max(0, seconds - Math.floor((Date.now() - start) / 1000));
      setLeft(l);
      if (l === 0) clearInterval(t);
    }, 500);
    return () => clearInterval(t);
  }, [seconds]);

  return (
    <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">⏳ AI 무료 사용량(분당 요청 수)을 잠시 넘었어요.</p>
      <p className="text-xs text-amber-800">무료 등급은 1분에 보낼 수 있는 요청 수가 정해져 있어요. 잠깐 기다리면 다시 쓸 수 있어요.</p>
      <button
        onClick={onRetry}
        disabled={left > 0}
        className="w-full rounded-xl bg-amber-500 py-3 font-semibold text-white disabled:bg-amber-200"
      >
        {left > 0 ? `${left}초 뒤에 다시 시도할 수 있어요` : "지금 다시 시도"}
      </button>
    </div>
  );
}
