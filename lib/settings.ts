import { sget, sset } from "./storage";

// 사용자 식단 설정 (이 기기 브라우저에 사용자별로 저장)
export type Settings = {
  people: number; // 인원 수
  skipBreakfast: boolean; // 아침 생략
  avoid: string[]; // 알레르기·못 먹는 재료
  targetKcal: number | null; // 1인 하루 목표 칼로리 (없으면 null)
};

export const DEFAULT_SETTINGS: Settings = { people: 1, skipBreakfast: false, avoid: [], targetKcal: null };

const KEY = "fridge-planner-settings";

export function loadSettings(): Settings {
  try {
    const raw = sget(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  try {
    sset(KEY, JSON.stringify(s));
  } catch {
    // 저장 실패는 무시
  }
}

// 서버로 들어온 값도 이 함수로 한 번 더 정리 (잘못된 값 방어)
export function sanitizeSettings(raw: unknown): Settings {
  const s = (raw ?? {}) as Partial<Settings>;
  const people = Math.min(6, Math.max(1, Math.round(Number(s.people) || 1)));
  const kcal = Number(s.targetKcal);
  return {
    people,
    skipBreakfast: Boolean(s.skipBreakfast),
    avoid: Array.isArray(s.avoid)
      ? Array.from(new Set(s.avoid.map((w) => String(w).trim()).filter(Boolean))).slice(0, 20)
      : [],
    targetKcal: kcal >= 800 && kcal <= 5000 ? Math.round(kcal) : null,
  };
}

// 텍스트에 피해야 할 재료 이름이 들어 있는지 검사 (띄어쓰기 무시)
// mode "name": 재료 이름 검사 / mode "text": 메뉴·레시피 문장 검사
// 한 글자 단어(예: "밀", "게")는 문장에서 오탐("노릇하게")이 많아서, 재료 이름의 앞·뒤에 붙은 경우만 검사
export function findAvoidWord(text: string, avoid: string[], mode: "name" | "text" = "name"): string | null {
  const t = text.replace(/\s/g, "").toLowerCase();
  for (const w of avoid) {
    const k = w.replace(/\s/g, "").toLowerCase();
    if (!k) continue;
    if (k.length === 1) {
      if (mode === "name" && (t === k || t.startsWith(k) || t.endsWith(k))) return w;
      continue;
    }
    if (t.includes(k)) return w;
  }
  return null;
}
