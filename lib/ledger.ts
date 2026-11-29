import type { ReceiptResult } from "./receipt";
import { sget, sset } from "./storage";

// 가계부 기록 (이 기기 브라우저에만 저장됨, 서버로 보내지 않음)
export type LedgerEntry = {
  key: string;
  date: string; // YYYY-MM-DD
  store: string | null;
  total: number;
  items: { name: string; category: string; price: number }[];
  savedAt: number;
};

const STORAGE_KEY = "fridge-planner-ledger";

export function loadLedger(): LedgerEntry[] {
  try {
    const raw = sget(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as LedgerEntry[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveLedger(list: LedgerEntry[]) {
  try {
    sset(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 저장 공간이 없거나 사파리 개인정보 보호 모드면 저장하지 않고 넘어감
  }
}

// 같은 영수증(날짜·시간·합계 동일)은 한 번만 저장
export function addReceiptToLedger(r: ReceiptResult): LedgerEntry[] {
  const date = r.date ?? new Date().toISOString().slice(0, 10);
  const key = `${date}_${r.time ?? ""}_${r.total}`;
  const list = loadLedger();
  if (list.some((e) => e.key === key)) return list;
  const entry: LedgerEntry = {
    key,
    date,
    store: r.store,
    total: r.total,
    items: r.items.map((it) => ({ name: it.name, category: it.category || "기타", price: it.price })),
    savedAt: Date.now(),
  };
  const next = [entry, ...list].sort((a, b) => b.date.localeCompare(a.date));
  saveLedger(next);
  return next;
}

export function removeLedgerEntry(key: string): LedgerEntry[] {
  const next = loadLedger().filter((e) => e.key !== key);
  saveLedger(next);
  return next;
}
export const LEDGER_STORAGE_BASE = STORAGE_KEY; // storageKey()로 감싸서 비교
