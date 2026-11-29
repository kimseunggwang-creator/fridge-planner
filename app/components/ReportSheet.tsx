"use client";

import { useState } from "react";
import { errorText, postJson } from "@/lib/client";

const REASONS: [string, string][] = [
  ["allergy", "알레르기·못 먹는 재료가 들어갔어요"],
  ["unsafe", "위험하거나 이상한 조리법이에요"],
  ["wrong", "재료·양·칼로리가 틀렸어요"],
  ["other", "기타"],
];

// 부적절한 AI 답변 신고 (개인정보 처리방침 작성지침의 '신고·이의 제기 방법')
export default function ReportSheet({
  target,
  onClose,
  onSent,
}: {
  target: string;
  onClose: () => void;
  onSent: (reason: string) => void;
}) {
  const [reason, setReason] = useState("allergy");
  const [detail, setDetail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setSending(true);
    setError(null);
    try {
      await postJson("/api/report", { reason, detail, target });
      onSent(REASONS.find(([k]) => k === reason)?.[1] ?? reason);
    } catch (e) {
      setError(errorText(e));
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/40" onClick={onClose}>
      <div
        className="sheet-enter w-full rounded-t-3xl bg-white p-5 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="AI 답변 신고"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-gray-300" />
        <h2 className="text-lg font-bold">🚩 AI 답변 신고</h2>
        <p className="mt-1 text-xs text-gray-500">대상: {target}</p>
        <div className="mt-4 space-y-2">
          {REASONS.map(([k, label]) => (
            <label key={k} className={`flex items-center gap-3 rounded-xl border p-3 ${reason === k ? "border-green-600 bg-green-50" : "border-gray-200"}`}>
              <input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} className="accent-green-600" />
              {label}
            </label>
          ))}
        </div>
        <textarea
          value={detail}
          onChange={(e) => setDetail(e.target.value.slice(0, 300))}
          placeholder="자세한 내용 (선택, 개인정보는 적지 마세요)"
          rows={3}
          className="mt-3 w-full rounded-xl border border-gray-200 p-3"
          style={{ fontSize: 16 }}
        />
        {error && <p className="mt-2 rounded-lg bg-red-50 p-2 text-red-600">{error}</p>}
        <button onClick={send} disabled={sending} className="mt-4 w-full rounded-2xl bg-gray-900 py-3.5 font-semibold text-white disabled:bg-gray-300">
          {sending ? "보내는 중…" : "신고 보내기"}
        </button>
        <button onClick={onClose} className="mt-2 w-full py-2 text-gray-500">
          취소
        </button>
      </div>
    </div>
  );
}
