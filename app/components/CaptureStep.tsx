"use client";

import { useRef, useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";
import { errorText, isAbort, postForm, resizeImage } from "@/lib/client";
import { useElapsed, waitMessage } from "./useElapsed";

export default function CaptureStep({ onAnalyzed }: { onAnalyzed: (r: ReceiptResult) => void }) {
  const [file, setFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sec = useElapsed(loading);

  function select(f: Blob, sample = false) {
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setIsSample(sample);
    setError(null);
  }

  function onSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) select(f);
    e.target.value = ""; // 같은 사진을 다시 골라도 반응하도록
  }

  async function analyze(target: Blob | null = file) {
    if (!target) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const blob = await resizeImage(target);
      const form = new FormData();
      form.append("image", blob, "receipt.jpg");
      const result = await postForm<ReceiptResult>("/api/receipt", form, controller.signal);
      if (result.items.length === 0) {
        throw new Error("영수증에서 품목을 찾지 못했어요. 밝은 곳에서 영수증 전체가 보이게 다시 찍어 주세요.");
      }
      onAnalyzed(result);
    } catch (e) {
      if (!isAbort(e)) setError(errorText(e));
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }

  // 영수증이 없어도 체험할 수 있는 예시 영수증 (가상의 매장·상품으로 만든 이미지)
  async function trySample() {
    try {
      const res = await fetch("/sample-receipt.jpg");
      if (!res.ok) throw new Error("예시 영수증을 불러오지 못했어요.");
      const blob = await res.blob();
      select(blob, true);
      await analyze(blob);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-dashed border-gray-300 bg-white p-4 text-center">
        {preview ? (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="영수증 미리보기" className="mx-auto max-h-72 rounded-lg" />
            {isSample && <p className="mt-2 text-xs text-gray-400">예시 영수증 (가상의 매장·상품)</p>}
          </div>
        ) : (
          <div className="py-6 text-gray-500">
            <div className="text-4xl">🧾</div>
            <div className="mt-2 text-sm">장 본 영수증을 찍어 주세요</div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <label className="cursor-pointer rounded-xl bg-gray-900 py-3 font-semibold text-white">
            📷 촬영하기
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onSelect} disabled={loading} />
          </label>
          <label className="cursor-pointer rounded-xl bg-gray-100 py-3 font-semibold text-gray-700">
            🖼️ 앨범에서 선택
            <input type="file" accept="image/*" className="hidden" onChange={onSelect} disabled={loading} />
          </label>
        </div>
      </div>

      <p className="rounded-xl bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
        🔒 카드번호·회원번호 같은 개인정보 부분은 가리고 찍어 주세요. 사진은 분석에만 쓰이고 서버에 저장되지 않아요.
      </p>

      <button
        onClick={() => analyze()}
        disabled={!file || loading}
        className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
      >
        {loading ? waitMessage("receipt", sec) : "분석하기"}
      </button>

      {loading && (
        <button onClick={() => abortRef.current?.abort()} className="w-full text-sm text-gray-500 underline">
          취소
        </button>
      )}

      {!loading && !file && (
        <button onClick={trySample} className="w-full rounded-2xl border border-green-600 py-3 text-sm font-semibold text-green-700">
          영수증이 없다면? 예시 영수증으로 체험하기
        </button>
      )}

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
