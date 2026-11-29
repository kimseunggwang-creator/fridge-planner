"use client";

import { useRef, useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";
import { ApiError, errorText, isAbort, postForm, resizeImage } from "@/lib/client";
import { getCachedReceipt, hashBlob, putCachedReceipt } from "@/lib/receiptCache";
import { useElapsed, waitMessage } from "./useElapsed";
import RetryCountdown from "./RetryCountdown";

type NotReceipt = { message: string; canForce: boolean };

export default function CaptureStep({ onAnalyzed }: { onAnalyzed: (r: ReceiptResult) => void }) {
  const [file, setFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [cached, setCached] = useState<ReceiptResult | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notReceipt, setNotReceipt] = useState<NotReceipt | null>(null);
  const [wait, setWait] = useState<{ seconds: number; at: number } | null>(null); // 분당 한도로 서버가 기다리는 중
  const [limitRetry, setLimitRetry] = useState<{ seconds: number; force: boolean } | null>(null); // 다시 시도까지 남은 시간
  const abortRef = useRef<AbortController | null>(null);
  const sec = useElapsed(loading);

  async function select(f: Blob, sample = false) {
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setIsSample(sample);
    setError(null);
    setNotReceipt(null);
    const h = await hashBlob(f);
    setHash(h);
    const c = getCachedReceipt(h);
    setCached(c);
    return { h, c };
  }

  function clear() {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setHash(null);
    setCached(null);
    setNotReceipt(null);
    setError(null);
  }

  function onSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // 같은 사진을 다시 골라도 반응하도록
    if (f) void select(f);
  }

  async function analyze(opts: { force?: boolean; ignoreCache?: boolean; target?: Blob; targetHash?: string | null; targetCached?: ReceiptResult | null } = {}) {
    const target = opts.target ?? file;
    const h = opts.targetHash !== undefined ? opts.targetHash : hash;
    const c = opts.targetCached !== undefined ? opts.targetCached : cached;
    if (!target) return;

    // 같은 사진을 이미 분석한 적 있으면 저장된 결과를 바로 사용
    if (c && !opts.ignoreCache) {
      onAnalyzed({ ...c, fromCache: true });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setVerified(false);
    setWait(null);
    setLimitRetry(null);
    setError(null);
    setNotReceipt(null);
    try {
      const big = await resizeImage(target, 1600, 0.85);
      const thumb = await resizeImage(big, 512, 0.7); // 빠른 판별용 작은 사진
      const form = new FormData();
      form.append("image", big, "receipt.jpg");
      form.append("thumb", thumb, "thumb.jpg");
      if (opts.force) form.append("force", "1");

      const result = await postForm<ReceiptResult>("/api/receipt", form, controller.signal, (p) => {
        if (p.stage === "verified") setVerified(true);
        if (p.stage === "waiting") setWait({ seconds: Number(p.seconds) || 0, at: Date.now() });
      });
      if (result.items.length === 0) {
        throw new Error("영수증에서 품목을 찾지 못했어요. 밝은 곳에서 영수증 전체가 보이게 다시 찍어 주세요.");
      }
      putCachedReceipt(h, result);
      onAnalyzed(result);
    } catch (e) {
      if (isAbort(e)) return;
      const retryAfter = Number((e as ApiError)?.data && ((e as ApiError).data as { retryAfter?: number }).retryAfter);
      if (e instanceof ApiError && e.code === "NOT_RECEIPT") {
        setNotReceipt({ message: e.message, canForce: Boolean((e.data as { canForce?: boolean })?.canForce) });
      } else if (e instanceof ApiError && e.code === "RATE_LIMIT" && retryAfter > 0) {
        setLimitRetry({ seconds: retryAfter, force: Boolean(opts.force) });
      } else {
        setError(errorText(e));
      }
    } finally {
      setLoading(false);
      setWait(null);
      abortRef.current = null;
    }
  }

  // 영수증이 없어도 체험할 수 있는 예시 영수증 (가상의 매장·상품으로 만든 이미지)
  async function trySample() {
    try {
      const res = await fetch("/sample-receipt.jpg");
      if (!res.ok) throw new Error("예시 영수증을 불러오지 못했어요.");
      const blob = await res.blob();
      const { h, c } = await select(blob, true);
      await analyze({ target: blob, targetHash: h, targetCached: c });
    } catch (e) {
      setError(errorText(e));
    }
  }

  const waitLeft = wait ? Math.max(0, wait.seconds - Math.floor((Date.now() - wait.at) / 1000)) : 0;
  const loadingText = waitLeft > 0
    ? `⏳ 사용량 제한 — ${waitLeft}초 기다렸다가 자동으로 다시 시도해요`
    : verified
    ? `✅ 영수증 확인 완료 · ${waitMessage("receipt", sec)}`
    : sec < 8
      ? `영수증인지 확인하는 중… ${sec}초`
      : waitMessage("receipt", sec);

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
          <label className={`rounded-xl py-3 font-semibold ${loading ? "bg-gray-300 text-white" : "cursor-pointer bg-gray-900 text-white"}`}>
            📷 촬영하기
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onSelect} disabled={loading} />
          </label>
          <label className={`rounded-xl py-3 font-semibold ${loading ? "bg-gray-100 text-gray-300" : "cursor-pointer bg-gray-100 text-gray-700"}`}>
            🖼️ 앨범에서 선택
            <input type="file" accept="image/*" className="hidden" onChange={onSelect} disabled={loading} />
          </label>
        </div>
      </div>

      {notReceipt ? (
        <div className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm">
          <p className="font-semibold text-orange-800">🙅 {notReceipt.message}</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={clear} className="rounded-xl bg-gray-900 py-3 font-semibold text-white">
              다시 찍기
            </button>
            {notReceipt.canForce ? (
              <button onClick={() => analyze({ force: true })} className="rounded-xl bg-white py-3 font-semibold text-gray-700">
                영수증 맞아요, 분석하기
              </button>
            ) : (
              <button onClick={trySample} className="rounded-xl bg-white py-3 font-semibold text-gray-700">
                예시 영수증 써보기
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className="rounded-xl bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
            🔒 카드번호·회원번호 같은 개인정보 부분은 가리고 찍어 주세요. 사진은 분석에만 쓰이고 서버에 저장되지 않아요.
          </p>

          <button
            onClick={() => analyze()}
            disabled={!file || loading}
            className="w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
          >
            {loading ? loadingText : cached ? "⚡ 저장된 분석 결과 바로 보기" : "분석하기"}
          </button>
          {!loading && cached && (
            <button onClick={() => analyze({ ignoreCache: true })} className="w-full text-sm text-gray-500 underline">
              이 사진을 AI로 다시 분석하기
            </button>
          )}
        </>
      )}

      {loading && (
        <button onClick={() => abortRef.current?.abort()} className="w-full text-sm text-gray-500 underline">
          취소
        </button>
      )}

      {!loading && !file && !notReceipt && (
        <button onClick={trySample} className="w-full rounded-2xl border border-green-600 py-3 text-sm font-semibold text-green-700">
          영수증이 없다면? 예시 영수증으로 체험하기
        </button>
      )}

      {limitRetry && !loading && (
        <RetryCountdown seconds={limitRetry.seconds} onRetry={() => analyze({ force: limitRetry.force })} />
      )}

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
