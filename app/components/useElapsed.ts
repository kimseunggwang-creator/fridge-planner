"use client";

import { useEffect, useState } from "react";

// 작업이 진행 중인 동안 지난 시간(초)을 셈
export function useElapsed(active: boolean): number {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!active) {
      setSec(0);
      return;
    }
    const start = Date.now();
    setSec(0);
    const t = setInterval(() => setSec(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, [active]);
  return sec;
}

// 기다리는 동안 보여줄 안내 문구 (오래 걸릴수록 이유를 설명)
export function waitMessage(kind: "receipt" | "plan" | "fridge" | "recipe", sec: number, attempt = 1): string {
  const base: Record<typeof kind, string[]> = {
    receipt: ["AI가 영수증 글자를 읽는 중", "상품명을 재료 이름으로 바꾸는 중", "보관 방법과 기간을 추정하는 중"],
    plan: ["AI가 식단을 짜는 중", "유통기한이 짧은 재료부터 배치하는 중", "메뉴 조합을 맞추는 중"],
    fridge: ["AI가 사진 속 재료를 찾는 중", "재료 양을 추정하는 중", "보관 기간을 추정하는 중"],
    recipe: ["AI가 레시피를 쓰는 중", "불 세기와 시간을 정리하는 중", "안전한 조리 순서를 확인하는 중"],
  };
  const list = base[kind];
  let text = list[Math.min(list.length - 1, Math.floor(sec / 12))];
  if (kind === "plan" && attempt > 1) text = `검증에서 문제 발견 → AI에게 ${attempt}차 재요청 중`;
  const slow = sec >= 60 ? " · 무료 AI 서버가 붐비면 1-2분 걸릴 수 있어요" : "";
  return `${text}… ${sec}초${slow}`;
}
