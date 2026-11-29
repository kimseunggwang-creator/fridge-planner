// 식단 생성 비교 실험 (앱의 /api/plan을 그대로 호출 → 실제 사용자와 똑같은 경로를 측정)
//
// 준비: 터미널 1에서 npm run dev 실행 (개발 모드에서만 실험용 설정 바꾸기가 허용됨)
// 실행: 터미널 2에서
//   node scripts/plan-experiment.mjs
//   node scripts/plan-experiment.mjs --prompts=basic,final --thinking=low,high --repeat=2
//   node scripts/plan-experiment.mjs --cases=real-3days --models=gemini-4-hydrogen,다른모델
//
// 비교하는 것
//   - 프롬프트: basic(규칙 없이 요청만) vs final(앱의 최종 프롬프트)
//   - 생각 수준(thinking): low / high / default
//   - 앱의 자동 검증·재요청이 문제를 얼마나 고치는지 (1차 통과율 → 최종 통과율)
// 결과: experiments/plan-results.csv, experiments/plan-summary.md

import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? ""];
  })
);
const list = (v, d) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : d);

const BASE = (args.url || "http://localhost:3000").replace(/\/$/, "");
const PROMPTS = list(args.prompts, ["basic", "final"]);
const THINKING = list(args.thinking, ["low"]);
const MODELS = list(args.models, [""]); // "" = 서버 기본 모델(GEMINI_MODEL)
const REPEAT = Number(args.repeat) || 1;
const MAX_ATTEMPTS = Number(args.attempts) || 3;
const DELAY_MS = Number(args.delay) || 4000;

const ROOT = process.cwd();
const CASE_DIR = path.join(ROOT, "experiments", "plan-cases");
const caseFilter = list(args.cases, null);
const cases = fs
  .readdirSync(CASE_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ id: f.replace(/\.json$/, ""), ...JSON.parse(fs.readFileSync(path.join(CASE_DIR, f), "utf8")) }))
  .filter((c) => !caseFilter || caseFilter.includes(c.id));

if (cases.length === 0) {
  console.error("experiments/plan-cases 에 실험 케이스(json)가 없어요.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 서버 응답(마지막 줄이 결과인 ndjson)을 읽기
async function callPlan(body) {
  const res = await fetch(`${BASE}/api/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: COOKIE },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if ((res.headers.get("content-type") ?? "").includes("ndjson")) {
    const last = text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && l !== "ping")
      .pop();
    if (!last) throw new Error("응답이 비어 있음");
    return JSON.parse(last);
  }
  return { status: res.status, body: JSON.parse(text) };
}

const problemCount = (v) => (v ? v.problems.length + v.avoidHits.length + (v.missingMeals > 0 ? 1 : 0) : null);

// 서버가 켜져 있는지 먼저 확인
try {
  await fetch(`${BASE}/api/info`);
} catch {
  console.error(`${BASE} 에 연결할 수 없어요. 다른 터미널에서 npm run dev 를 먼저 실행하세요.`);
  process.exit(1);
}

// 로그인 (앱 API는 로그인한 사람만 쓸 수 있음) → .env.local의 APP_USER_1 계정 사용
function firstAccount() {
  if (args.id && args.password) return { id: args.id, password: args.password };
  try {
    const env = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
    const line = env.split(/\r?\n/).find((l) => l.startsWith("APP_USER_1="));
    if (!line) return null;
    const [id, password] = line.slice("APP_USER_1=".length).replace(/^['"]|['"]$/g, "").split("|");
    return { id: id.trim(), password: password.trim() };
  } catch {
    return null;
  }
}
const account = firstAccount();
if (!account) {
  console.error(".env.local에 APP_USER_1이 없어요. 로그인 계정을 먼저 설정하세요. (또는 --id=아이디 --password=비밀번호)");
  process.exit(1);
}
const loginRes = await fetch(`${BASE}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(account),
});
if (!loginRes.ok) {
  console.error("실험용 로그인 실패:", (await loginRes.json().catch(() => ({}))).error ?? loginRes.status);
  process.exit(1);
}
const COOKIE = (loginRes.headers.get("set-cookie") ?? "").split(";")[0];
console.log(`실험용 로그인: ${account.id}`);

const rows = [];
const total = cases.length * MODELS.length * PROMPTS.length * THINKING.length * REPEAT;
let n = 0;
let stopReason = null; // 하루 한도에 걸리면 남은 실험을 멈추고 지금까지 결과만 저장

for (const c of cases) {
  if (stopReason) break;
  for (const model of MODELS) {
    if (stopReason) break;
    for (const promptVersion of PROMPTS) {
      if (stopReason) break;
      for (const thinking of THINKING) {
        if (stopReason) break;
        for (let r = 1; r <= REPEAT; r++) {
          if (stopReason) break;
          n++;
          const label = `[${n}/${total}] ${c.id} | ${model || "기본 모델"} | ${promptVersion} | thinking=${thinking} | #${r}`;
          const row = { case: c.id, days: c.days, model: model || "(기본)", prompt: promptVersion, thinking, run: r };
          const started = Date.now();
          let previous;
          let first = null;
          let last = null;
          let attempts = 0;
          let invalid = 0;
          let aiSeconds = 0;

          try {
            for (let a = 1; a <= MAX_ATTEMPTS; a++) {
              attempts = a;
              const payload = {
                ingredients: c.ingredients,
                days: c.days,
                settings: c.settings,
                previous,
                overrides: { thinking, model: model || undefined, promptVersion },
              };
              let { status, body } = await callPlan(payload);
              if (status === 429 && body?.code === "RATE_LIMIT" && Number(body?.retryAfter) > 0 && Number(body.retryAfter) <= 90) {
                console.log(`${label} → 분당 한도, ${body.retryAfter}초 기다렸다가 다시 시도`);
                await sleep((Number(body.retryAfter) + 1) * 1000);
                ({ status, body } = await callPlan(payload));
              }
              if (status === 429 && body?.code === "RATE_LIMIT_DAY") {
                stopReason = `하루 무료 한도를 다 써서 실험을 멈췄어요. ${body.error ?? ""} 지금까지 결과만 저장해요.`;
                throw new Error("하루 한도");
              }
              aiSeconds += Number(body?.seconds) || 0;
              if (status === 422 && body?.error === "INVALID_JSON") {
                invalid++;
                previous = { text: body.rawText ?? "", feedback: "JSON 형식이 올바르지 않아. 같은 형식의 올바른 JSON으로만 다시 답해줘." };
                if (a < MAX_ATTEMPTS) await sleep(DELAY_MS);
                continue;
              }
              if (status !== 200) throw new Error(body?.error ?? `HTTP ${status}`);
              if (!first) first = body.validation;
              last = body.validation;
              row.model = body.meta?.model ?? row.model;
              if (!body.feedback) break;
              previous = { text: body.rawText, feedback: body.feedback };
              if (a < MAX_ATTEMPTS) await sleep(DELAY_MS);
            }

            row.attempts = attempts;
            row.invalid_json = invalid;
            row.first_ok = first ? problemCount(first) === 0 : false;
            row.final_ok = last ? problemCount(last) === 0 : false;
            row.first_issue_count = problemCount(first) ?? "";
            row.final_issue_count = problemCount(last) ?? "";
            row.first_leftover = first ? first.problems.filter((p) => p.problem === "leftover").length : "";
            row.first_overuse = first ? first.problems.filter((p) => p.problem === "overuse").length : "";
            row.first_avoid_hits = first ? first.avoidHits.length : "";
            row.first_missing_meals = first ? first.missingMeals : "";
            row.ai_seconds = Math.round(aiSeconds * 10) / 10;
            row.wall_seconds = Math.round((Date.now() - started) / 100) / 10;
            console.log(
              `${label} → 1차 ${row.first_ok ? "통과" : `문제 ${row.first_issue_count}개`} / 최종 ${row.final_ok ? "통과" : `문제 ${row.final_issue_count}개`} · 시도 ${attempts}회 · AI ${row.ai_seconds}초`
            );
          } catch (e) {
            row.error = String(e?.message ?? e).slice(0, 200).replace(/[\n,]/g, " ");
            row.wall_seconds = Math.round((Date.now() - started) / 100) / 10;
            console.log(`${label} → 오류: ${row.error}`);
            if (stopReason) console.log("\n⛔ " + stopReason);
          }
          rows.push(row);
          if (n < total) await sleep(DELAY_MS);
        }
      }
    }
  }
}

const cols = [
  "case", "days", "model", "prompt", "thinking", "run", "attempts", "invalid_json", "first_ok", "final_ok",
  "first_issue_count", "final_issue_count", "first_leftover", "first_overuse", "first_avoid_hits",
  "first_missing_meals", "ai_seconds", "wall_seconds", "error",
];
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => r[c] ?? "").join(","))].join("\n");
fs.writeFileSync(path.join(ROOT, "experiments", "plan-results.csv"), "﻿" + csv);

const groups = new Map();
for (const r of rows) {
  const key = `${r.model}|${r.prompt}|${r.thinking}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}
const avg = (arr, f) => {
  const v = arr.map(f).filter((x) => typeof x === "number" && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const pct = (x) => (x == null ? "-" : `${Math.round(x * 100)}%`);
const num = (x, d = 1) => (x == null ? "-" : x.toFixed(d));

const lines = [
  "| 모델 | 프롬프트 | Thinking | 실행 수 | 1차 통과율 | 최종 통과율 | 평균 시도 수 | 1차 평균 문제 수 | 최종 평균 문제 수 | 평균 AI 시간(초) |",
  "|---|---|---|---|---|---|---|---|---|---|",
];
for (const [key, arr] of groups) {
  const [model, prompt, thinking] = key.split("|");
  const ok = arr.filter((r) => !r.error);
  lines.push(
    `| ${model} | ${prompt} | ${thinking} | ${arr.length} | ${pct(avg(ok, (r) => (r.first_ok ? 1 : 0)))} | ${pct(avg(ok, (r) => (r.final_ok ? 1 : 0)))} | ${num(avg(ok, (r) => r.attempts))} | ${num(avg(ok, (r) => r.first_issue_count))} | ${num(avg(ok, (r) => r.final_issue_count))} | ${num(avg(ok, (r) => r.ai_seconds))} |`
  );
}

const summary = `# 식단 생성 비교 실험 결과

- 실행 일시: ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
- 케이스: ${cases.map((c) => `${c.id}(${c.days}일)`).join(", ")}
- 반복: 조건마다 ${REPEAT}회, 최대 시도 ${MAX_ATTEMPTS}회 (1차 + 자동 재요청)
${stopReason ? `- ⛔ ${stopReason}\n` : ""}
${lines.join("\n")}

지표 설명
- 1차 통과율: AI의 첫 답이 앱 검증(냉장 재료 남김 없음, 양 초과 없음, 알레르기 재료 없음, 빈 끼니 없음)을 바로 통과한 비율
- 최종 통과율: 앱이 문제를 알려주고 자동 재요청한 뒤 통과한 비율 → 1차와의 차이가 "검증 + 재요청" 구조의 효과
- 문제 수: 남은 냉장 재료·초과 사용 재료·알레르기 포함 끼니 수 + 빈 끼니(있으면 1)
`;
fs.writeFileSync(path.join(ROOT, "experiments", "plan-summary.md"), summary);
console.log("\n" + lines.join("\n"));
console.log("\n저장 완료: experiments/plan-results.csv, experiments/plan-summary.md");
