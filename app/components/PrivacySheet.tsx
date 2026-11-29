"use client";

import { CONSENT_VERSION } from "@/lib/consent";

// 동의 화면과 처리방침에서 같이 쓰는 표
export const COLLECT_ROWS: [string, string, string][] = [
  ["이메일·이름(닉네임)·비밀번호", "회원가입·로그인, 사용자별 기록 구분, 인증번호·비밀번호 찾기 메일 발송", "회원 탈퇴 시 바로 삭제 (비밀번호는 암호화해서 저장)"],
  ["영수증·냉장고 사진", "AI 분석(품목·재료 인식)", "분석 후 바로 버림 (서버에 저장 안 함)"],
  ["구매 품목·금액·매장·날짜", "가계부, 식단 재료", "이 기기에 저장, 직접 삭제할 때까지"],
  ["식단·레시피·식단 설정(인원·끼니·목표 칼로리)", "식단 생성·보관", "이 기기에 저장, 직접 삭제할 때까지"],
  ["로그인 유지 정보(쿠키)", "다시 로그인하지 않아도 되게", "30일 또는 로그아웃 시까지"],
];

export const OVERSEAS_ROWS: [string, string][] = [
  ["이전받는 자", "Google LLC (Gemini API)"],
  ["이전 국가", "미국"],
  ["이전 항목", "영수증·냉장고 사진, 재료 목록, 식단 설정(알레르기 동의 시 제외 재료 포함)"],
  ["이전 시기·방법", "AI 분석을 요청할 때마다 암호화 통신(HTTPS)으로 전송"],
  ["이용 목적", "영수증·사진 인식, 식단·레시피 생성"],
  ["보유 기간", "Google 약관에 따라 남용 감시 목적으로 일정 기간 보관 후 삭제. 유료 API라 AI 학습에 쓰이지 않음"],
];

// 개인정보 처리 위탁 (다른 회사에 맡기는 일)
export const PROCESSOR_ROWS: [string, string][] = [
  ["Supabase Inc.", "회원 계정 저장·로그인 인증 (서버 위치: 대한민국 서울 리전)"],
  ["Google LLC (Gmail)", "인증번호·비밀번호 찾기 메일 발송"],
  ["Google LLC (Gemini API)", "영수증·사진 AI 분석 (아래 국외 이전 참고)"],
];

export const HEALTH_ROWS: [string, string, string][] = [
  ["알레르기·못 먹는 재료", "식단·레시피에서 해당 재료 제외, 결과 검사", "이 기기에 저장, 동의 철회 또는 삭제 시까지"],
];

export function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-gray-200 text-xs">
      <table className="w-full border-collapse">
        <thead className="bg-gray-50 text-gray-500">
          <tr>
            {head.map((h) => (
              <th key={h} className="border-b border-gray-200 px-2 py-1.5 text-left font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => (
                <td key={j} className={`border-b border-gray-100 px-2 py-1.5 ${j === 0 ? "font-medium text-gray-800" : "text-gray-600"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 개인정보 처리방침 (생성형 AI 서비스 항목 포함)
export default function PrivacySheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/40" onClick={onClose}>
      <div
        className="sheet-enter max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-sm leading-relaxed text-gray-800"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="개인정보 처리방침"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" />
        <h2 className="text-xl font-bold">개인정보 처리방침</h2>
        <p className="mt-1 text-xs text-gray-400">시행일 {CONSENT_VERSION} · 수업 과제용 서비스</p>

        <h3 className="mt-5 font-semibold">1. 처리하는 개인정보와 목적·보유 기간</h3>
        <Table head={["항목", "목적", "보유 기간"]} rows={COLLECT_ROWS} />
        <p className="mt-2 text-xs text-gray-500">
          [선택] 건강정보: 알레르기·못 먹는 재료는 별도 동의를 받은 경우에만 저장해요. 동의하지 않아도 다른 기능은 모두 쓸 수 있어요.
        </p>

        <h3 className="mt-5 font-semibold">2. 개인정보 처리 위탁</h3>
        <Table head={["받는 곳", "맡기는 일"]} rows={PROCESSOR_ROWS} />

        <h3 className="mt-5 font-semibold">3. 개인정보의 국외 이전</h3>
        <Table head={["구분", "내용"]} rows={OVERSEAS_ROWS} />
        <p className="mt-2 text-xs text-gray-500">국외 이전을 거부하면 AI 분석 기능을 쓸 수 없어요. 저장된 기록 보기와 가계부는 계속 쓸 수 있어요.</p>

        <h3 className="mt-5 font-semibold">4. 생성형 AI 이용에 관한 사항</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
          <li>
            <b>이용 목적·대상</b>: 장 본 재료로 식단과 레시피를 만들려는 자취생·1인 가구. 의료·영양 상담용이 아니에요.
          </li>
          <li>
            <b>처리 항목</b>: 올린 사진, 재료 목록, 식단 설정, AI가 만든 결과(식단·레시피). 결과는 이 기기에만 저장돼요.
          </li>
          <li>
            <b>민감한 정보 입력 주의</b>: 영수증의 카드번호·승인번호·전화번호는 AI가 결과에 쓰지 않도록 지시하지만, 가능하면 가리고 찍어 주세요.
          </li>
          <li>
            <b>AI 학습 이용 여부</b>: 유료 API를 사용하므로 입력한 내용이 Google의 AI 모델 학습에 쓰이지 않아요. 이 앱도 입력 내용을 학습에 쓰지 않아요.
          </li>
          <li>
            <b>학습 이용 거부</b>: 학습에 쓰지 않으므로 별도 거부 절차가 필요 없어요. 방침이 바뀌면 다시 동의를 받아요.
          </li>
          <li>
            <b>부적절한 답변 신고</b>: 식단표·레시피 아래 ‘🚩 신고하기’로 알레르기 재료 포함, 위험한 조리법 등을 신고할 수 있어요.
          </li>
        </ul>

        <h3 className="mt-5 font-semibold">5. 이용자의 권리</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
          <li>‘내 정보’에서 저장된 기록을 확인하고, 모두 삭제하고, 선택 동의를 철회할 수 있어요.</li>
          <li>‘내 정보 → 회원 탈퇴’를 누르면 계정(이메일·이름·비밀번호)이 바로 삭제돼요.</li>
          <li>필수 동의를 철회하려면 ‘내 정보 → 동의 철회 후 로그아웃’을 누르세요. 다시 쓰려면 동의가 필요해요.</li>
          <li>만 14세 미만은 이 서비스를 이용할 수 없어요.</li>
        </ul>

        <h3 className="mt-5 font-semibold">6. 안전성 확보 조치</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
          <li>AI API 키와 회원 서버 키는 서버에만 두고 화면(브라우저)에 보내지 않아요.</li>
          <li>비밀번호는 이 앱이 보관하지 않고, 회원 서버(Supabase)에 암호화(해시)되어 저장돼요.</li>
          <li>가입할 때 이메일 인증번호로 본인 이메일인지 확인해요.</li>
          <li>로그인 정보는 서명된 쿠키(HttpOnly)로 관리해 자바스크립트로 읽을 수 없어요.</li>
          <li>비밀번호를 10번 틀리면 10분 동안 로그인을 막아요.</li>
          <li>사진은 서버에 저장하지 않고, 서버 기록(로그)에는 사진·품목 내용을 남기지 않아요.</li>
        </ul>

        <h3 className="mt-5 font-semibold">7. 개인정보 보호책임자</h3>
        <p className="mt-1 text-gray-700">앱 제작자(수업 과제 제출자). 문의와 신고는 앱 안의 ‘신고하기’를 이용해 주세요.</p>

        <button onClick={onClose} className="mt-6 w-full rounded-2xl bg-gray-100 py-3 font-semibold">
          닫기
        </button>
      </div>
    </div>
  );
}
