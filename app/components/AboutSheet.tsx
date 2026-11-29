"use client";

import { useEffect, useState } from "react";

type Info = {
  model: string;
  checkModel?: string;
  thinking: string;
  receiptPrompt: string;
  planPrompt: string;
  keyConfigured: boolean;
};

// AI 사용 안내: 무엇을 AI가 하고, 무엇을 앱이 검증하며, 어떤 한계가 있는지 투명하게 보여줌
export default function AboutSheet({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    fetch("/api/info")
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-10 text-sm leading-relaxed text-gray-800"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="AI 사용 안내"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" />
        <h2 className="text-xl font-bold">ℹ️ AI 사용 안내</h2>

        <h3 className="mt-4 font-semibold">🤖 AI가 하는 일</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>먼저 작은 사진으로 영수증인지 빠르게 확인하고, 아니면 바로 알려줌</li>
          <li>영수증 글자를 읽고, 줄임말 상품명을 재료 이름으로 바꾸고, 식재료·간식·비식품을 분류</li>
          <li>냉장고 사진에서 재료와 양을 추정</li>
          <li>보관기간을 고려해 식단을 짜고, 초보용 레시피를 작성</li>
        </ul>

        <h3 className="mt-4 font-semibold">✅ 앱이 직접 확인하는 것 (AI를 그대로 믿지 않음)</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>품목 가격 합계가 영수증 합계와 맞는지</li>
          <li>재료를 가진 양보다 많이 쓰지 않는지, 냉장 재료가 남지 않는지</li>
          <li>알레르기·못 먹는 재료가 메뉴나 레시피에 들어가지 않았는지</li>
          <li>빈 끼니가 없는지, 하루 칼로리 합계 (목표와 비교)</li>
          <li>문제가 있으면 AI에게 문제를 알려 자동으로 다시 짜게 함 (최대 3회)</li>
        </ul>

        <h3 className="mt-4 font-semibold">⚠️ AI의 한계</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>보관일수·양·칼로리는 추정치예요. 실제 유통기한과 포장지를 확인하세요.</li>
          <li>같은 사진이라도 실행할 때마다 결과가 조금씩 다를 수 있어요. 그래서 수정 단계를 뒀어요.</li>
          <li>가공식품 속 숨은 성분(예: 소스 속 우유·밀)까지는 알 수 없어요.</li>
          <li>영수증이 아닌 사진은 거절하도록 했지만, 흐린 사진은 잘못 읽을 수 있어요.</li>
        </ul>

        <h3 className="mt-4 font-semibold">🔒 개인정보</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>사진은 분석에만 쓰이고 서버에 저장되지 않아요.</li>
          <li>AI에게 카드번호·승인번호·전화번호를 결과에 쓰지 말라고 지시해요.</li>
          <li>가계부·설정·식단은 이 기기 브라우저에 계정별로 나눠 저장돼요. 공유 링크도 식단 내용이 링크 안에만 들어 있고 서버로 보내지지 않아요.</li>
          <li>유료 AI API를 써서, 입력한 사진·내용이 Google의 AI 학습에 쓰이지 않아요.</li>
          <li>자세한 내용은 ‘내 정보 → 개인정보 처리방침’에서 볼 수 있어요.</li>
        </ul>

        <h3 className="mt-4 font-semibold">💾 저장</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>만든 식단은 ‘내 식단’에 자동 저장돼요 (최근 20개). 다시 짜거나 새 영수증을 찍어도 이전 식단은 남아요.</li>
          <li>같은 폰에서 다른 계정으로 로그인하면 기록이 따로 보여요.</li>
          <li>사파리와 홈 화면 앱, 폰과 노트북은 저장 공간이 따로예요. 다른 곳에서 보려면 식단의 🔗 공유 링크로 여세요.</li>
          <li>같은 사진은 다시 분석하지 않고 저장된 결과를 바로 보여줘요.</li>
        </ul>

        <h3 className="mt-4 font-semibold">⏳ 사용량 한도</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          <li>AI는 1분·하루에 보낼 수 있는 요청 수가 정해져 있어요.</li>
          <li>로그인한 사람만 AI를 쓸 수 있어서, 다른 사람이 API 사용량을 쓰지 못해요.</li>
          <li>분당 한도에 걸리면 잠깐 기다렸다가 자동으로 다시 시도하고, 하루 한도에 걸리면 다시 쓸 수 있는 시각을 알려줘요.</li>
        </ul>

        <h3 className="mt-4 font-semibold">⚙️ 사용 중인 AI</h3>
        {info ? (
          <p className="mt-1 text-gray-700">
            모델 {info.model}
            {info.checkModel && info.checkModel !== info.model ? ` (빠른 판별: ${info.checkModel})` : ""} · 생각 수준 {info.thinking} ·
            영수증 프롬프트 {info.receiptPrompt} · 식단 프롬프트 {info.planPrompt}
            {!info.keyConfigured && <span className="block text-red-600">서버에 API 키가 설정되지 않았어요.</span>}
          </p>
        ) : (
          <p className="mt-1 text-gray-400">불러오는 중…</p>
        )}
        <p className="mt-1 text-xs text-gray-400">모델과 프롬프트는 비교 실험 결과를 바탕으로 골랐어요. (README 참고)</p>

        <button onClick={onClose} className="mt-6 w-full rounded-2xl bg-gray-100 py-3 font-semibold">
          닫기
        </button>
      </div>
    </div>
  );
}
