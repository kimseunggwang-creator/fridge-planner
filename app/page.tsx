"use client";

import { useEffect, useRef, useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";
import { ingredientsKey, toIngredients, type Ingredient } from "@/lib/ingredients";
import { isValidationOk, toAttempt, type Attempt, type PlanApiResponse, type PlanResult } from "@/lib/plan";
import type { Recipe } from "@/lib/recipe";
import { DEFAULT_SETTINGS, findAvoidWord, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import { addReceiptToLedger, loadLedger, removeLedgerEntry, LEDGER_STORAGE_BASE, type LedgerEntry } from "@/lib/ledger";
import { clearSession, loadSession, saveSession } from "@/lib/session";
import {
  addPlan,
  deletePlan,
  loadPlans,
  planTitle,
  PLANS_STORAGE_BASE,
  requestPersistentStorage,
  saveRecipeToPlan,
  toggleCooked,
  updatePlan,
  type SavedPlan,
} from "@/lib/plans";
import { decodePlan, encodePlan, readShareCode, shareUrl } from "@/lib/share";
import { AUTH_EXPIRED_EVENT, errorText, isAbort, postJsonRaw } from "@/lib/client";
import { deleteAccount, fetchMe, logout, type User } from "@/lib/account";
import type { Checks } from "./components/ConsentChecks";
import { clearUserData, migrateLegacyData, setStorageUser, storageKey } from "@/lib/storage";
import {
  addReport,
  clearConsent,
  loadConsent,
  loadReports,
  newConsent,
  saveConsent,
  withHealth,
  type Consent,
  type ReportEntry,
} from "@/lib/consent";
import CaptureStep from "./components/CaptureStep";
import EditStep from "./components/EditStep";
import PlanView from "./components/PlanView";
import SavedPlans from "./components/SavedPlans";
import LedgerView from "./components/LedgerView";
import AboutSheet from "./components/AboutSheet";
import InstallHint from "./components/InstallHint";
import LoginScreen from "./components/LoginScreen";
import ConsentScreen from "./components/ConsentScreen";
import PrivacySheet from "./components/PrivacySheet";
import ReportSheet from "./components/ReportSheet";
import MyPage from "./components/MyPage";
import TabBar, { type Tab } from "./components/TabBar";
import { useElapsed, waitMessage } from "./components/useElapsed";

type Phase = "loading" | "login" | "consent" | "app";
type Step = "capture" | "edit" | "plan";

const STEP_LABEL: Record<Step, string> = { capture: "① 영수증", edit: "② 재료·기간", plan: "③ 식단표" };

// 1차 생성 + 검증 실패 시 최대 2번 재요청 (요청마다 AI 호출 1번씩 따로 보냄)
const MAX_ATTEMPTS = 3;

// 공유 링크를 한 번만 처리하기 위한 기록 (개발 모드에서 화면이 두 번 그려져도 중복 저장 방지)
const handledShareCodes = new Set<string>();

type PlanApiError = { error?: string; code?: string; rawText?: string; seconds?: number };

const TITLE: Record<Tab, string> = { make: "냉장고 플래너", saved: "내 식단", ledger: "가계부", my: "내 정보" };

const HEALTH_AGREE_TEXT =
  "[선택] 건강정보 수집·이용에 동의할까요?\n\n항목: 알레르기·못 먹는 재료\n목적: 식단·레시피에서 빼고 결과를 검사\n보유: 이 기기에 저장, 동의 철회·삭제 시까지\n\n동의하지 않아도 다른 기능은 그대로 쓸 수 있어요.";

function receiptInfo(r: ReceiptResult | null): SavedPlan["receipt"] {
  return r ? { store: r.store, date: r.date, total: r.total } : null;
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [accountsConfigured, setAccountsConfigured] = useState(true);
  const [signupEnabled, setSignupEnabled] = useState(false);
  const [deleteEnabled, setDeleteEnabled] = useState(false);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [consent, setConsent] = useState<Consent | null>(null);

  const [tab, setTab] = useState<Tab>("make");
  const [step, setStep] = useState<Step>("capture");
  const [receipt, setReceipt] = useState<ReceiptResult | null>(null);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [planResult, setPlanResult] = useState<PlanResult | null>(null);
  const [currentPlanId, setCurrentPlanId] = useState<string | null>(null);
  const [plans, setPlans] = useState<SavedPlan[]>([]);
  const [openPlanId, setOpenPlanId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [planLoading, setPlanLoading] = useState(false);
  const [planAttempt, setPlanAttempt] = useState(1);
  const [planWait, setPlanWait] = useState<{ seconds: number; at: number } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [reports, setReports] = useState<ReportEntry[]>([]);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [showAbout, setShowAbout] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // 로그아웃·계정 전환 때마다 1씩 증가 → 진행 중이던 AI 결과가 다른 계정에 저장되지 않게 막음
  const epochRef = useRef(0);
  const planSec = useElapsed(planLoading);
  const planWaitLeft = planWait ? Math.max(0, planWait.seconds - Math.floor((Date.now() - planWait.at) / 1000)) : 0;
  const loadingText =
    planWaitLeft > 0
      ? `⏳ 사용량 제한 — ${planWaitLeft}초 기다렸다가 자동으로 다시 시도해요`
      : waitMessage("plan", planSec, planAttempt);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }

  // 화면 상태를 처음으로 (로그아웃·계정 전환)
  function resetState() {
    epochRef.current += 1;
    abortRef.current?.abort();
    setTab("make");
    setStep("capture");
    setReceipt(null);
    setIngredients([]);
    setPlanResult(null);
    setCurrentPlanId(null);
    setPlans([]);
    setOpenPlanId(null);
    setSettings(DEFAULT_SETTINGS);
    setPlanLoading(false);
    setPlanError(null);
    setLedger([]);
    setReports([]);
    setReportTarget(null);
    setShowAbout(false);
    setShowPolicy(false);
  }

  // 로그인한 사용자의 저장 기록 불러오기
  function hydrate(c: Consent | null) {
    void requestPersistentStorage();
    const s = loadSession();
    let saved = loadPlans();
    if (s) {
      // 이전 버전에서 만든 식단은 "내 식단"으로 옮겨서 보존
      if (s.planResult && !s.currentPlanId) {
        const r = addPlan({
          title: planTitle(s.planResult, s.receipt?.store ?? null),
          result: s.planResult,
          receipt: receiptInfo(s.receipt),
        });
        s.currentPlanId = r.ok ? r.plan.id : null;
        saved = r.list;
        saveSession(s);
      }
      setStep(s.step);
      setReceipt(s.receipt);
      setIngredients(s.ingredients);
      setPlanResult(s.planResult);
      setCurrentPlanId(s.currentPlanId ?? null);
    } else {
      setStep("capture");
    }
    setPlans(saved);
    let st = loadSettings();
    // 건강정보 선택 동의가 없으면 알레르기 목록은 저장하지 않음
    if (!c?.health && st.avoid.length) {
      st = { ...st, avoid: [] };
      saveSettings(st);
    }
    setSettings(st);
    setLedger(loadLedger());
    setReports(loadReports());
  }

  // signupConsent: 회원가입 화면에서 받은 동의 → 이 계정의 동의 기록으로 저장
  function enterUser(u: User, signupConsent?: Checks) {
    resetState();
    setStorageUser(u.uid);
    const moved = migrateLegacyData(u.uid);
    if (signupConsent?.age14 && signupConsent.required && signupConsent.overseas) saveConsent(newConsent(signupConsent.health));
    const c = loadConsent();
    setUser(u);
    setConsent(c);
    setLoginNotice(null);
    hydrate(c);
    if (moved) showToast(`이 기기에 있던 기록을 ${u.name}님 계정으로 옮겼어요.`);
    if (c) {
      setPhase("app");
      openSharedLink();
    } else {
      setPhase("consent");
    }
  }

  async function doLogout(notice: string | null = null) {
    resetState();
    setStorageUser(null);
    setUser(null);
    setConsent(null);
    setLoginNotice(notice);
    setPhase("login");
    await logout();
  }

  // 앱을 열 때: 로그인 상태 확인
  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then(({ user: u, accountsConfigured: configured, signupEnabled: se, deleteEnabled: de }) => {
        if (cancelled) return;
        setAccountsConfigured(configured);
        setSignupEnabled(se);
        setDeleteEnabled(de);
        if (u) enterUser(u);
        else setPhase("login");
      })
      .catch(() => {
        if (cancelled) return;
        setLoginNotice("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
        setPhase("login");
      });

    // 로그인이 만료되면 (API가 401을 주면) 로그인 화면으로
    const onExpired = () => {
      resetState();
      setStorageUser(null);
      setUser(null);
      setConsent(null);
      setLoginNotice("로그인이 만료됐어요. 다시 로그인해 주세요.");
      setPhase("login");
    };
    // 다른 탭에서 바뀐 내용 반영 (지금 사용자의 기록만)
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey(PLANS_STORAGE_BASE)) setPlans(loadPlans());
      if (e.key === storageKey(LEDGER_STORAGE_BASE)) setLedger(loadLedger());
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
      window.removeEventListener("storage", onStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 작업 내용이 바뀔 때마다 저장 → 새로고침해도 유지
  useEffect(() => {
    if (phase === "app" && user) saveSession({ step, receipt, ingredients, planResult, currentPlanId });
  }, [phase, user, step, receipt, ingredients, planResult, currentPlanId]);

  function openSharedLink() {
    const code = readShareCode();
    if (code && !handledShareCodes.has(code)) {
      handledShareCodes.add(code);
      void importShared(code);
    }
  }

  async function importShared(code: string) {
    const payload = await decodePlan(code);
    history.replaceState(null, "", location.pathname + location.search);
    if (!payload) {
      showToast("링크를 열 수 없어요. 링크가 중간에 잘리지 않았는지 확인해 주세요.");
      return;
    }
    const r = addPlan({
      title: payload.title,
      result: payload.result,
      receipt: payload.receipt,
      cooked: payload.cooked,
      importKey: `${code.slice(0, 48)}:${code.length}`,
    });
    setPlans(r.list);
    setTab("saved");
    setOpenPlanId(r.plan.id);
    showToast(r.ok ? "링크로 받은 식단을 내 식단에 저장했어요." : "저장 공간이 부족해서 저장하지 못했어요.");
  }

  function agree(health: boolean) {
    const c = newConsent(health);
    saveConsent(c);
    setConsent(c);
    if (!health && settings.avoid.length) changeSettings({ ...settings, avoid: [] }, c);
    setPhase("app");
    openSharedLink();
  }

  // [선택] 건강정보 동의 / 철회
  function toggleHealth() {
    if (!consent) return;
    if (consent.health) {
      if (!confirm("건강정보 동의를 철회할까요?\n저장된 알레르기·못 먹는 재료 목록이 지워지고, 식단에서 빼지 않게 돼요.")) return;
      const c = withHealth(consent, false);
      saveConsent(c);
      setConsent(c);
      changeSettings({ ...settings, avoid: [] }, c);
      showToast("건강정보 동의를 철회하고 알레르기 목록을 지웠어요.");
    } else {
      if (!confirm(HEALTH_AGREE_TEXT)) return;
      const c = withHealth(consent, true);
      saveConsent(c);
      setConsent(c);
      showToast("이제 알레르기·못 먹는 재료를 설정할 수 있어요.");
    }
  }

  function clearData() {
    if (!user || !consent) return;
    if (!confirm("이 기기에 저장된 내 식단·가계부·설정을 모두 지울까요? 되돌릴 수 없어요.")) return;
    clearUserData(user.uid);
    saveConsent(consent); // 기록 삭제는 동의 철회와 별개라서 동의 기록은 다시 남김
    const u = user;
    resetState();
    setStorageUser(u.uid);
    hydrate(consent);
    setTab("my");
    showToast("이 기기의 내 기록을 모두 지웠어요.");
  }

  async function removeAccount() {
    if (!user) return;
    if (!confirm("정말 탈퇴할까요?\n계정(이메일·이름·비밀번호)이 바로 삭제되고, 이 기기에 있는 내 식단·가계부도 지워져요. 되돌릴 수 없어요.")) return;
    try {
      await deleteAccount();
    } catch (e) {
      showToast(errorText(e));
      return;
    }
    clearUserData(user.uid);
    void doLogout("탈퇴가 완료됐어요. 계정과 이 기기의 기록을 모두 지웠어요.");
  }

  function withdraw() {
    if (!confirm("필수 동의를 철회하고 로그아웃할까요?\n다시 쓰려면 동의가 필요해요. 저장된 기록은 남아요 (지우려면 먼저 ‘모두 삭제’를 누르세요).")) return;
    clearConsent();
    void doLogout("동의를 철회하고 로그아웃했어요.");
  }

  function changeSettings(s: Settings, c: Consent | null = consent) {
    const next = c?.health ? s : { ...s, avoid: [] };
    setSettings(next);
    saveSettings(next);
  }

  function handleAnalyzed(r: ReceiptResult) {
    if (planResult) showToast("이전 식단은 ‘내 식단’에 저장돼 있어요.");
    setReceipt(r);
    setIngredients(toIngredients(r.items));
    setPlanResult(null);
    setCurrentPlanId(null);
    setPlanError(null);
    setLedger(addReceiptToLedger(r));
    setStep("edit");
  }

  async function generate(days: number) {
    const epoch = epochRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setPlanLoading(true);
    setPlanAttempt(1);
    setPlanError(null);

    const snapshot = settings;
    const usable = ingredients.filter((i) => !findAvoidWord(i.name, snapshot.avoid));
    const attempts: Attempt[] = [];
    let previous: { text: string; feedback: string } | undefined;
    let last: PlanApiResponse | null = null;

    try {
      for (let n = 1; n <= MAX_ATTEMPTS; n++) {
        setPlanAttempt(n);
        setPlanWait(null);
        let res: { ok: boolean; status: number; data: PlanApiResponse & PlanApiError };
        try {
          res = await postJsonRaw<PlanApiResponse & PlanApiError>(
            "/api/plan",
            { ingredients: usable, days, settings: snapshot, previous },
            controller.signal,
            (p) => {
              if (p.stage === "waiting") setPlanWait({ seconds: Number(p.seconds) || 0, at: Date.now() });
            }
          );
        } catch (e) {
          // 재요청 중 연결이 끊겨도 앞선 식단은 살려서 보여줌
          if (last && !isAbort(e)) {
            attempts.push({ attempt: n, seconds: 0, problems: [], avoidHits: [], missingMeals: 0, error: errorText(e).slice(0, 40) });
            break;
          }
          throw e;
        }
        const { ok, status, data } = res;
        if (epoch !== epochRef.current) return; // 그사이 로그아웃·계정 전환됨

        if (!ok && last && data.error !== "INVALID_JSON") {
          // 재요청이 실패(예: 사용량 한도)해도 앞선 식단은 버리지 않음
          attempts.push({
            attempt: n,
            seconds: 0,
            problems: [],
            avoidHits: [],
            missingMeals: 0,
            error: data.code === "RATE_LIMIT" || data.code === "RATE_LIMIT_DAY" ? "사용량 한도" : (data.error ?? "오류").slice(0, 40),
          });
          break;
        }

        if (!ok) {
          if (data.error === "INVALID_JSON" && n < MAX_ATTEMPTS) {
            attempts.push({ attempt: n, seconds: data.seconds ?? 0, invalidJson: true, problems: [], avoidHits: [], missingMeals: 0 });
            previous = {
              text: data.rawText ?? "",
              feedback: "JSON 형식이 올바르지 않아. 같은 형식의 올바른 JSON으로만 다시 답해줘.",
            };
            continue;
          }
          if (data.code === "PLAN_IMPOSSIBLE") {
            throw new Error(`🚫 식단을 만들 수 없어요. ${data.error ?? ""} 재료를 추가하거나 빠진 품목을 넣어 주세요.`);
          }
          throw new Error(
            data.error === "INVALID_JSON" ? "AI 응답 형식이 올바르지 않아요. 다시 시도해 주세요." : data.error ?? `서버 오류 (${status})`
          );
        }

        attempts.push(toAttempt(n, data.seconds, data.validation));
        last = data;
        if (isValidationOk(data.validation) || !data.feedback) break;
        // 앱(서버)이 찾은 문제를 AI에게 알려주고 다시 요청
        previous = { text: data.rawText, feedback: data.feedback };
      }

      if (epoch !== epochRef.current) return;
      if (!last || last.plan.days.length === 0) throw new Error("식단을 만들지 못했어요. 다시 시도해 주세요.");
      const result: PlanResult = {
        plan: last.plan,
        validation: last.validation,
        attempts,
        settings: snapshot,
        days,
        ingredientsKey: ingredientsKey(usable),
      };

      // 만든 식단은 "내 식단"에 자동 저장 (다시 짜도 이전 식단은 그대로 남음)
      const saved = addPlan({ title: planTitle(result, receipt?.store ?? null), result, receipt: receiptInfo(receipt) });
      setPlans(saved.list);
      setCurrentPlanId(saved.ok ? saved.plan.id : null);
      setPlanResult(result);
      setStep("plan");
      showToast(saved.ok ? "내 식단에 저장했어요 ✓" : "저장 공간이 부족해서 내 식단에 저장하지 못했어요. 오래된 식단을 지워 주세요.");
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (!isAbort(e) && epoch === epochRef.current) setPlanError(errorText(e));
    } finally {
      if (epoch === epochRef.current) {
        setPlanLoading(false);
        setPlanWait(null);
        abortRef.current = null;
      }
    }
  }

  function cancelPlan() {
    abortRef.current?.abort();
  }

  function restart() {
    if (receipt) {
      const msg = planResult
        ? "새 영수증을 찍을까요? 지금 식단은 ‘내 식단’에 저장돼 있어요."
        : "새 영수증을 찍을까요? 지금 고친 재료 목록은 사라져요.";
      if (!confirm(msg)) return;
    }
    cancelPlan();
    setStep("capture");
    setReceipt(null);
    setIngredients([]);
    setPlanResult(null);
    setCurrentPlanId(null);
    setPlanError(null);
    clearSession();
  }

  async function share(p: SavedPlan) {
    try {
      const url = shareUrl(await encodePlan(p));
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: `냉장고 플래너 · ${p.title}`, url });
          return;
        } catch (e) {
          if (isAbort(e)) return; // 사용자가 공유 창을 닫음
        }
      }
      await navigator.clipboard.writeText(url);
      showToast("링크를 복사했어요. 다른 기기나 홈 화면 앱에서 열면 식단이 저장돼요.");
    } catch {
      showToast("링크를 만들지 못했어요. 다시 시도해 주세요.");
    }
  }

  function rename(id: string) {
    const p = plans.find((x) => x.id === id);
    const name = prompt("식단 이름", p?.title ?? "");
    if (name && name.trim()) setPlans(updatePlan(id, () => ({ title: name.trim().slice(0, 40) })));
  }

  function remove(id: string) {
    if (!confirm("이 식단을 삭제할까요? 되돌릴 수 없어요.")) return;
    setPlans(deletePlan(id));
    if (id === currentPlanId) setCurrentPlanId(null);
    setOpenPlanId(null);
    showToast("식단을 삭제했어요.");
  }

  function changeTab(t: Tab) {
    if (t === "saved" && tab === "saved") setOpenPlanId(null);
    setTab(t);
    window.scrollTo({ top: 0 });
  }

  const current = currentPlanId ? plans.find((p) => p.id === currentPlanId) ?? null : null;
  const opened = openPlanId ? plans.find((p) => p.id === openPlanId) ?? null : null;
  const canGo: Record<Step, boolean> = { capture: true, edit: Boolean(receipt), plan: Boolean(planResult) };

  function planHandlers(id: string | null) {
    return {
      onToggleCooked: id ? (key: string) => setPlans(toggleCooked(id, key)) : undefined,
      onRecipeLoaded: (key: string, recipe: Recipe) => {
        if (id) setPlans(saveRecipeToPlan(id, key, recipe));
      },
      onReport: (target: string) => setReportTarget(target),
    };
  }

  const toastView = toast && (
    <div
      role="status"
      className="toast-enter fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] mx-auto w-fit max-w-[90%] rounded-full bg-gray-900/90 px-4 py-2 text-center text-sm text-white shadow-lg"
    >
      {toast}
    </div>
  );

  if (phase === "loading") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3">
        <div className="splash-pulse flex h-20 w-20 items-center justify-center rounded-[1.6rem] bg-green-600 text-4xl shadow-lg shadow-green-600/30">
          🧾
        </div>
        <p className="text-sm text-gray-400">냉장고 플래너</p>
      </div>
    );
  }

  if (phase === "login" || !user) {
    return (
      <>
        <LoginScreen
          onLogin={enterUser}
          notice={loginNotice}
          accountsConfigured={accountsConfigured}
          signupEnabled={signupEnabled}
        />
        {toastView}
      </>
    );
  }

  if (phase === "consent" || !consent) {
    return <ConsentScreen name={user.name} onAgree={agree} onDecline={() => void doLogout()} />;
  }

  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-30 bg-gray-50/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-md items-end justify-between px-4 pb-2 pt-3">
          <div className="min-w-0">
            {tab === "make" && <p className="truncate text-xs text-gray-500">{user.name}님, 장 본 거 정리해 볼까요?</p>}
            <h1 className="text-[1.7rem] font-bold leading-tight tracking-tight">{TITLE[tab]}</h1>
          </div>
          {tab === "make" && receipt && (
            <button onClick={restart} className="mb-1 shrink-0 rounded-full bg-white px-3 py-1.5 text-sm text-green-700 shadow-sm">
              + 새 영수증
            </button>
          )}
        </div>
      </header>

      <main
        key={tab}
        className="screen-enter mx-auto max-w-md px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-2 text-gray-900"
      >
        {tab === "make" && (
          <>
            <InstallHint />
            <nav className="mb-5 flex gap-1 text-xs" aria-label="단계">
              {(Object.keys(STEP_LABEL) as Step[]).map((s) => (
                <button
                  key={s}
                  onClick={() => canGo[s] && !planLoading && setStep(s)}
                  disabled={!canGo[s] || planLoading}
                  className={`flex-1 rounded-full py-1.5 text-center ${
                    s === step
                      ? "bg-green-600 font-semibold text-white"
                      : canGo[s]
                        ? "bg-white text-gray-700 underline decoration-dotted"
                        : "bg-white text-gray-300"
                  }`}
                >
                  {STEP_LABEL[s]}
                </button>
              ))}
            </nav>

            {step === "capture" && <CaptureStep onAnalyzed={handleAnalyzed} />}

            {step === "edit" && receipt && (
              <EditStep
                receipt={receipt}
                ingredients={ingredients}
                onChange={setIngredients}
                onGenerate={generate}
                onCancel={cancelPlan}
                settings={settings}
                onSettingsChange={(s) => changeSettings(s)}
                loading={planLoading}
                loadingText={loadingText}
                error={planError}
                onRetake={restart}
                onViewPlan={planResult ? () => setStep("plan") : undefined}
                planIngredientsKey={planResult?.ingredientsKey ?? null}
                allergyAllowed={consent.health}
                onEnableAllergy={toggleHealth}
              />
            )}

            {step === "plan" && planResult && (
              <>
                <PlanView
                  data={planResult}
                  title={current?.title}
                  cooked={current?.cooked ?? []}
                  recipes={current?.recipes ?? {}}
                  {...planHandlers(currentPlanId)}
                  onShare={() =>
                    share(
                      current ?? {
                        id: "current",
                        createdAt: Date.now(),
                        title: planTitle(planResult, receipt?.store ?? null),
                        result: planResult,
                        receipt: receiptInfo(receipt),
                        cooked: [],
                        recipes: {},
                      }
                    )
                  }
                  onBack={() => setStep("edit")}
                  backLabel="재료·설정 수정"
                  onRegenerate={() => generate(planResult.days)}
                  onCancel={cancelPlan}
                  regenerating={planLoading}
                  loadingText={loadingText}
                  savedNote={current ? "💾 내 식단에 자동 저장됨 · 다시 짜도 이전 식단은 남아 있어요" : null}
                />
                {planError && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{planError}</p>}
              </>
            )}
          </>
        )}

        {tab === "saved" &&
          (opened ? (
            <PlanView
              data={opened.result}
              title={opened.title}
              cooked={opened.cooked}
              recipes={opened.recipes}
              {...planHandlers(opened.id)}
              onShare={() => share(opened)}
              onRename={() => rename(opened.id)}
              onDelete={() => remove(opened.id)}
              onBack={() => setOpenPlanId(null)}
              backLabel="내 식단 목록"
            />
          ) : (
            <SavedPlans plans={plans} onOpen={setOpenPlanId} />
          ))}

        {tab === "ledger" && <LedgerView entries={ledger} onRemove={(key) => setLedger(removeLedgerEntry(key))} />}

        {tab === "my" && (
          <MyPage
            user={user}
            consent={consent}
            planCount={plans.length}
            ledgerCount={ledger.length}
            reports={reports}
            onToggleHealth={toggleHealth}
            onShowPolicy={() => setShowPolicy(true)}
            onShowAbout={() => setShowAbout(true)}
            onClearData={clearData}
            onWithdraw={withdraw}
            onDeleteAccount={user.provider === "supabase" ? removeAccount : undefined}
            deleteEnabled={deleteEnabled}
            onLogout={() => {
              if (confirm("로그아웃할까요? 기록은 이 기기에 그대로 남아요.")) void doLogout();
            }}
          />
        )}
      </main>

      {showAbout && <AboutSheet onClose={() => setShowAbout(false)} />}
      {showPolicy && <PrivacySheet onClose={() => setShowPolicy(false)} />}
      {reportTarget && (
        <ReportSheet
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSent={(reason) => {
            setReports(addReport({ at: Date.now(), reason, target: reportTarget }));
            setReportTarget(null);
            showToast("신고가 접수됐어요. 알려 줘서 고마워요!");
          }}
        />
      )}
      {toastView}

      <TabBar tab={tab} onChange={changeTab} badge={plans.length} />
    </div>
  );
}
