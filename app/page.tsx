"use client";

import { useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";

async function resizeImage(file: File, max = 1600): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.85)
  );
}

const ROLE_LABEL: Record<string, string> = {
  main: "주재료",
  side: "곁들임",
  seasoning: "양념",
  snack: "간식",
  none: "식품 아님",
};

const STORAGE_LABEL: Record<string, string> = {
  fridge: "냉장",
  freezer: "냉동",
  room: "상온",
};

export default function Home() {
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReceiptResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
    setError(null);
  }

  async function analyze() {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const blob = await resizeImage(file);
      const form = new FormData();
      form.append("image", blob, "receipt.jpg");
      const res = await fetch("/api/receipt", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 발생했어요.");
    } finally {
      setLoading(false);
    }
  }

  const foodItems =
    result?.items.filter((it) => ["main", "side", "seasoning"].includes(it.meal_role)) ?? [];
  const otherItems =
    result?.items.filter((it) => !["main", "side", "seasoning"].includes(it.meal_role)) ?? [];

  return (
    <main className="mx-auto min-h-screen max-w-md bg-white p-5 text-gray-900">
      <h1 className="mb-1 text-2xl font-bold">🧾 냉장고 플래너</h1>
      <p className="mb-6 text-sm text-gray-500">영수증을 찍으면 식단과 가계부를 만들어 드려요</p>

      <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-gray-300 p-6 text-center">
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onSelect}
        />
        {preview ? (
          <img src={preview} alt="영수증" className="mx-auto max-h-64 rounded-lg" />
        ) : (
          <span className="text-gray-500">📷 눌러서 영수증 촬영하기</span>
        )}
      </label>

      <button
        onClick={analyze}
        disabled={!file || loading}
        className="mt-4 w-full rounded-2xl bg-green-600 py-4 font-semibold text-white disabled:bg-gray-300"
      >
        {loading ? "AI가 영수증을 읽는 중..." : "분석하기"}
      </button>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}

      {result && (
        <section className="mt-6 space-y-6">
          <div className="rounded-2xl bg-gray-50 p-4 text-sm">
            <p>날짜: {result.date ?? "알 수 없음"}</p>
            <p>매장: {result.store ?? "알 수 없음"}</p>
            <p className="mt-1 text-lg font-bold">합계 {result.total.toLocaleString()}원</p>
            {!result.check.matches && (
              <p className="mt-2 text-orange-600">
                ⚠️ 품목 합계({result.check.items_sum.toLocaleString()}원)가 영수증 합계와 달라요.
                품목을 확인해 주세요.
              </p>
            )}
          </div>

          <div>
            <h2 className="mb-2 font-bold">🥬 식단에 쓸 재료 ({foodItems.length})</h2>
            <ul className="space-y-2">
              {foodItems.map((it) => (
                <li
                  key={it.id}
                  className={`rounded-xl border p-3 text-sm ${
                    it.confidence === "low" ? "border-yellow-400 bg-yellow-50" : "border-gray-200"
                  }`}
                >
                  <div className="flex justify-between font-semibold">
                    <span>{it.name}</span>
                    <span>{it.price.toLocaleString()}원</span>
                  </div>
                  <div className="mt-1 text-gray-500">
                    {ROLE_LABEL[it.meal_role]} · {it.amount}
                    {it.storage && ` · ${STORAGE_LABEL[it.storage]} ${it.shelf_life_days}일`}
                  </div>
                  {it.confidence === "low" && (
                    <div className="mt-1 text-yellow-700">확인 필요: 영수증 표기 "{it.raw_name}"</div>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="mb-2 font-bold">🛒 기타 품목 ({otherItems.length})</h2>
            <ul className="space-y-1 text-sm text-gray-600">
              {otherItems.map((it) => (
                <li key={it.id} className="flex justify-between">
                  <span>
                    {it.name} <span className="text-gray-400">({ROLE_LABEL[it.meal_role]})</span>
                  </span>
                  <span>{it.price.toLocaleString()}원</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}