// 이 기기(브라우저) 저장소를 사용자별로 나누는 도우미
// 로그인하면 setStorageUser(uid)로 칸을 정하고, 모든 저장은 "fp:<uid>:<이름>" 키에 들어감
// → 같은 폰에서 계정을 바꿔도 식단·가계부가 섞이지 않음

let prefix = "";

export function setStorageUser(uid: string | null) {
  prefix = uid ? `fp:${uid}:` : "";
}

export function storageKey(base: string): string {
  return prefix + base;
}

export function sget(base: string): string | null {
  try {
    return localStorage.getItem(storageKey(base));
  } catch {
    return null;
  }
}

// 저장 공간이 부족하면 예외가 나므로, 부르는 쪽에서 처리
export function sset(base: string, value: string) {
  localStorage.setItem(storageKey(base), value);
}

export function sremove(base: string) {
  try {
    localStorage.removeItem(storageKey(base));
  } catch {
    // 무시
  }
}

// 로그인 기능이 생기기 전에 저장된 기록 (사용자 구분 없는 키)
const LEGACY_KEYS = [
  "fridge-planner-session",
  "fridge-planner-recipes",
  "fridge-planner-settings",
  "fridge-planner-plans",
  "fridge-planner-ledger",
  "fridge-planner-receipt-cache",
];
const MIGRATED_FLAG = "fridge-planner-legacy-migrated";

// 예전 기록이 있으면 처음 로그인한 계정으로 옮김 (한 번만). 옮겼으면 true
export function migrateLegacyData(uid: string): boolean {
  try {
    if (localStorage.getItem(MIGRATED_FLAG)) return false;
    let moved = false;
    for (const k of LEGACY_KEYS) {
      const v = localStorage.getItem(k);
      if (v == null) continue;
      const target = `fp:${uid}:${k}`;
      if (localStorage.getItem(target) == null) localStorage.setItem(target, v);
      localStorage.removeItem(k);
      moved = true;
    }
    localStorage.setItem(MIGRATED_FLAG, uid);
    return moved;
  } catch {
    return false;
  }
}

// 이 사용자의 기록을 이 기기에서 모두 지움
export function clearUserData(uid: string) {
  try {
    const p = `fp:${uid}:`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(p)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // 무시
  }
}

// 로그인 화면의 "아이디 저장" (사용자 칸 밖에 저장)
const LAST_ID = "fridge-planner-last-id";
export function loadLastId(): string {
  try {
    return localStorage.getItem(LAST_ID) ?? "";
  } catch {
    return "";
  }
}
export function saveLastId(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_ID, id);
    else localStorage.removeItem(LAST_ID);
  } catch {
    // 무시
  }
}
