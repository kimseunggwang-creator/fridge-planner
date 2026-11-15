"use client";

import { useMemo, useState } from "react";
import type { LedgerEntry } from "@/lib/ledger";

type Props = { entries: LedgerEntry[]; onRemove: (key: string) => void };

export default function LedgerView({ entries, onRemove }: Props) {
  const months = useMemo(
    () => Array.from(new Set(entries.map((e) => e.date.slice(0, 7)))).sort().reverse(),
    [entries]
  );
  const [month, setMonth] = useState<string | null>(null);
  const current = month && months.includes(month) ? month : months[0];

  const monthEntries = entries.filter((e) => e.date.startsWith(current ?? ""));
  const total = monthEntries.reduce((s, e) => s + e.total, 0);

  // 카테고리별 합계 (앱 코드가 직접 계산)
  const byCategory = new Map<string, number>();
  for (const e of monthEntries) {
    for (const it of e.items) byCategory.set(it.category, (byCategory.get(it.category) ?? 0) + it.price);
  }
  const categories = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]);
  const maxValue = Math.max(1, ...categories.map(([, v]) => v));

  // 이번 달 기록을 엑셀에서 열 수 있는 CSV 파일로 내보내기
  function exportCsv() {
    const cell = (v: string | number) => {
      let t = String(v);
      if (/^[=+\-@]/.test(t)) t = `'${t}`; // 엑셀 수식으로 실행되지 않게
      return `"${t.replace(/"/g, '""')}"`;
    };
    const rows = [["날짜", "매장", "품목", "카테고리", "금액"].map(cell).join(",")];
    for (const e of monthEntries) {
      for (const it of e.items) rows.push([e.date, e.store ?? "", it.name, it.category, it.price].map(cell).join(","));
    }
    const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `가계부-${current}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
        <div className="text-4xl">📒</div>
        <p className="mt-2">아직 가계부 기록이 없어요.</p>
        <p>영수증을 분석하면 자동으로 저장돼요.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-2 overflow-x-auto">
        {months.map((m) => (
          <button
            key={m}
            onClick={() => setMonth(m)}
            className={`shrink-0 rounded-full px-3 py-1 text-sm ${m === current ? "bg-green-600 text-white" : "bg-white text-gray-600"}`}
          >
            {m.replace("-", "년 ")}월
          </button>
        ))}
      </div>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between">
          <p className="text-sm text-gray-500">이번 달 지출</p>
          <button onClick={exportCsv} className="text-xs text-green-700">
            CSV 내보내기
          </button>
        </div>
        <p className="text-3xl font-bold">{total.toLocaleString()}원</p>
        <p className="mt-1 text-xs text-gray-400">영수증 {monthEntries.length}장</p>
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-bold">카테고리별</h2>
        <ul className="space-y-2 text-sm">
          {categories.map(([cat, value]) => (
            <li key={cat}>
              <div className="flex justify-between">
                <span>{cat}</span>
                <span className="text-gray-600">
                  {value.toLocaleString()}원 <span className="text-gray-400">({Math.round((value / Math.max(1, total)) * 100)}%)</span>
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-gray-100">
                <div className="h-2 rounded-full bg-green-500" style={{ width: `${(value / maxValue) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="mb-2 font-bold">영수증 기록</h2>
        <ul className="divide-y text-sm">
          {monthEntries.map((e) => (
            <li key={e.key} className="flex items-center justify-between py-2">
              <div>
                <p className="font-semibold">{e.store ?? "매장 미상"}</p>
                <p className="text-xs text-gray-400">
                  {e.date} · {e.items.length}개 품목
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span>{e.total.toLocaleString()}원</span>
                <button
                  onClick={() => {
                    if (confirm("이 영수증 기록을 삭제할까요?")) onRemove(e.key);
                  }}
                  className="text-gray-300"
                  aria-label="삭제"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-center text-xs text-gray-400">가계부 기록은 이 기기에만 저장돼요.</p>
    </div>
  );
}
