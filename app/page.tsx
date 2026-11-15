"use client";

import { useEffect, useRef, useState } from "react";
import type { ReceiptResult } from "@/lib/receipt";
import { toIngredients, type Ingredient } from "@/lib/ingredients";
import { isValidationOk, toAttempt, type Attempt, type PlanApiResponse, type PlanResult } from "@/lib/plan";
import { DEFAULT_SETTINGS, findAvoidWord, loadSettings, saveSettings, type Settings } from "@/lib/settings";
import { addReceiptToLedger, loadLedger, removeLedgerEntry, type LedgerEntry } from "@/lib/ledger";
import { clearSession, loadSession, saveSession } from "@/lib/session";
import { errorText, isAbort, postJsonRaw } from "@/lib/client";
import CaptureStep from "./components/CaptureStep";
import EditStep from "./components/EditStep";
import PlanView from "./components/PlanView";
import LedgerView from "./components/LedgerView";
import AboutSheet from "./components/AboutSheet";
import InstallHint from "./components/InstallHint";
import { useElapsed, waitMessage } from "./components/useElapsed";

type Tab = "plan" | "ledger";
type Step = "capture" | "edit" | "plan";

const STEP_LABEL: Record<Step, string> = { capture: "① 영수증", edit: "② 재료·기간", plan: "③ 식단표" };

// 1차 생성 + 검증 실패 시 최대 2번 재요청 (요청마다 AI 호출 1번씩 따로 보냄)
const MAX_ATTEMPTS = 3;

type PlanApiError = { error?: string; rawText?: string; seconds?: number };

export default function Home() {
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>("plan");
  const [step, setStep] = useState<Step>("capture");
  const [receipt, setReceipt] = useState<ReceiptResult | null>(null);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [planResult, setPlanResult] = useState<PlanResult | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [planLoading, setPlanLoading] = useState(false);
  const [planAttempt, setPlanAttempt] = useState(1);
  const [planError, setPlanError] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [showAbout, setShowAbout] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const planSec = useElapsed(planLoading);
  const loadingText = waitMessage("plan", planSec, planAttempt);

  // 처음 열 때 이 기기에 저장된 작업·설정·가계부 불러오기
  useEffect(() => {
    const s = loadSession();
    if (s) {
      setStep(s.step);
      setReceipt(s.receipt);
      setIngredients(s.ingredients);
      setPlanResult(s.planResult);
    }
    setSettings(loadSettings());
    setLedger(loadLedger());
    setHydrated(true);
  }, []);

  // 작업 내용이 바뀔 때마다 저장 → 새로고침해도 유지
  useEffect(() => {
    if (hydrated) saveSession({ step, receipt, ingredients, planResult });
  }, [hydrated, step, receipt, ingredients, planResult]);

  function changeSettings(s: Settings) {
    setSettings(s);
    saveSettings(s);
  }

  function handleAnalyzed(r: ReceiptResult) {
    setReceipt(r);
    setIngredients(toIngredients(r.items));
    setPlanResult(null);
    setPlanError(null);
    setLedger(addReceiptToLedger(r));
    setStep("edit");
  }

  async function generate(days: number) {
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
        const { ok, status, data } = await postJsonRaw<PlanApiResponse & PlanApiError>(
          "/api/plan",
          { ingredients: usable, days, settings: snapshot, previous },
          controller.signal
        );

        if (!ok) {
          if (data.error === "INVALID_JSON" && n < MAX_ATTEMPTS) {
            attempts.push({ attempt: n, seconds: data.seconds ?? 0, invalidJson: true, problems: [], avoidHits: [], missingMeals: 0 });
            previous = {
              text: data.rawText ?? "",
              feedback: "JSON 형식이 올바르지 않아. 같은 형식의 올바른 JSON으로만 다시 답해줘.",
            };
            continue;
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

      if (!last || last.plan.days.length === 0) throw new Error("식단을 만들지 못했어요. 다시 시도해 주세요.");
      setPlanResult({ plan: last.plan, validation: last.validation, attempts, settings: snapshot, days });
      setStep("plan");
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (!isAbort(e)) setPlanError(errorText(e));
    } finally {
      setPlanLoading(false);
      abortRef.current = null;
    }
  }

  function cancelPlan() {
    abortRef.current?.abort();
  }

  function restart() {
    if (step === "plan" && !confirm("지금 식단을 지우고 새 영수증을 찍을까요?")) return;
    cancelPlan();
    setStep("capture");
    setReceipt(null);
    setIngredients([]);
    setPlanResult(null);
    setPlanError(null);
    clearSession();
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-gray-50 px-4 pb-24 pt-6 text-gray-900">
      <header className="mb-4 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">🧾 냉장고 플래너</h1>
          <p className="text-sm text-gray-500">영수증 한 장으로 식단과 가계부를</p>
        </div>
        <div className="mt-1 flex items-center gap-3 text-sm text-gray-500">
          {tab === "plan" && step !== "capture" && <button onClick={restart}>새 영수증</button>}
          <button onClick={() => setShowAbout(true)} aria-label="AI 사용 안내">
            ℹ️
          </button>
        </div>
      </header>

      <InstallHint />

      {!hydrated ? (
        <p className="py-20 text-center text-sm text-gray-400">불러오는 중…</p>
      ) : (
        <>
          {tab === "plan" && (
            <>
              <ol className="mb-5 flex gap-1 text-xs">
                {(Object.keys(STEP_LABEL) as Step[]).map((s) => (
                  <li
                    key={s}
                    className={`flex-1 rounded-full py-1 text-center ${
                      s === step ? "bg-green-600 font-semibold text-white" : "bg-white text-gray-400"
                    }`}
                  >
                    {STEP_LABEL[s]}
                  </li>
                ))}
              </ol>

              {step === "capture" && <CaptureStep onAnalyzed={handleAnalyzed} />}

              {step === "edit" && receipt && (
                <EditStep
                  receipt={receipt}
                  ingredients={ingredients}
                  onChange={setIngredients}
                  onGenerate={generate}
                  onCancel={cancelPlan}
                  settings={settings}
                  onSettingsChange={changeSettings}
                  loading={planLoading}
                  loadingText={loadingText}
                  error={planError}
                />
              )}

              {step === "plan" && planResult && (
                <>
                  <PlanView
                    data={planResult}
                    onBack={() => setStep("edit")}
                    onRegenerate={() => generate(planResult.days)}
                    onCancel={cancelPlan}
                    regenerating={planLoading}
                    loadingText={loadingText}
                  />
                  {planError && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{planError}</p>}
                </>
              )}
            </>
          )}

          {tab === "ledger" && <LedgerView entries={ledger} onRemove={(key) => setLedger(removeLedgerEntry(key))} />}
        </>
      )}

      {showAbout && <AboutSheet onClose={() => setShowAbout(false)} />}

      <nav className="fixed inset-x-0 bottom-0 border-t bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid max-w-md grid-cols-2 text-sm">
          <button
            onClick={() => setTab("plan")}
            className={`py-3 ${tab === "plan" ? "font-bold text-green-700" : "text-gray-400"}`}
          >
            🍽️ 식단
          </button>
          <button
            onClick={() => setTab("ledger")}
            className={`py-3 ${tab === "ledger" ? "font-bold text-green-700" : "text-gray-400"}`}
          >
            📒 가계부
          </button>
        </div>
      </nav>
    </main>
  );
}
