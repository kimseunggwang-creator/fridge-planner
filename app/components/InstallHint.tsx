"use client";

import { useEffect, useState } from "react";

const KEY = "fridge-planner-install-hint-closed";

// 아이폰 사파리에서 처음 열었을 때 "홈 화면에 추가" 방법을 알려줌 (한 번 닫으면 다시 안 뜸)
export default function InstallHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      const nav = navigator as Navigator & { standalone?: boolean };
      const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
      if (isIOS && !standalone && !localStorage.getItem(KEY)) setShow(true);
    } catch {
      // 확인할 수 없으면 표시하지 않음
    }
  }, []);

  if (!show) return null;

  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl bg-green-50 p-3 text-xs text-green-900">
      <span className="text-base">📲</span>
      <p className="flex-1 leading-relaxed">
        아래 <b>공유 버튼</b> → <b>홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있어요.
      </p>
      <button
        onClick={() => {
          setShow(false);
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            // 무시
          }
        }}
        className="text-green-700"
        aria-label="안내 닫기"
      >
        ✕
      </button>
    </div>
  );
}
