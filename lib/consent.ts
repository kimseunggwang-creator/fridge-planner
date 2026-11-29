import { sget, sremove, sset } from "./storage";

// 개인정보 수집·이용 동의 기록 (사용자별로 이 기기에 저장)
// 동의 내용(항목·목적 등)이 바뀌면 CONSENT_VERSION을 올려서 다시 동의를 받음
export const CONSENT_VERSION = "2026-11-29.2"; // 회원가입(Supabase·메일 발송 위탁) 추가

export type Consent = {
  version: string;
  agreedAt: number; // 필수 동의 시각
  age14: true; // [필수] 만 14세 이상
  required: true; // [필수] 개인정보 수집·이용
  overseas: true; // [필수] AI 분석을 위한 국외 이전 (Google, 미국)
  health: boolean; // [선택] 건강정보(알레르기·못 먹는 재료)
  healthAt: number | null; // 선택 동의(또는 철회)한 시각
};

const KEY = "fridge-planner-consent";

export function loadConsent(): Consent | null {
  try {
    const c = JSON.parse(sget(KEY) ?? "null") as Consent | null;
    if (!c || c.version !== CONSENT_VERSION || !c.required || !c.overseas || !c.age14) return null;
    return { ...c, health: Boolean(c.health) };
  } catch {
    return null;
  }
}

export function saveConsent(c: Consent) {
  try {
    sset(KEY, JSON.stringify(c));
  } catch {
    // 저장 실패 시 다음에 다시 동의 화면이 나옴
  }
}

export function newConsent(health: boolean, now = Date.now()): Consent {
  return { version: CONSENT_VERSION, agreedAt: now, age14: true, required: true, overseas: true, health, healthAt: now };
}

export function withHealth(c: Consent, health: boolean, now = Date.now()): Consent {
  return { ...c, health, healthAt: now };
}

// 부적절한 답변 신고 내역 (내 정보 화면에서 확인)
export type ReportEntry = { at: number; reason: string; target: string };
const REPORT_KEY = "fridge-planner-reports";

export function loadReports(): ReportEntry[] {
  try {
    const l = JSON.parse(sget(REPORT_KEY) ?? "[]");
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}

export function addReport(r: ReportEntry): ReportEntry[] {
  const next = [r, ...loadReports()].slice(0, 50);
  try {
    sset(REPORT_KEY, JSON.stringify(next));
  } catch {
    // 무시
  }
  return next;
}

// 필수 동의 철회 (다음 로그인 때 다시 동의 화면이 나옴)
export function clearConsent() {
  sremove(KEY);
}
