// 영수증 인식 비교 실험
// 사용법:
//   node --env-file=.env.local scripts/experiment.mjs
//   node --env-file=.env.local scripts/experiment.mjs --prompts=v1,v2,v3 --thinking=low,high --repeat=2
//   빠른 판별 속도까지: --prompts=v3,precheck
//   node --env-file=.env.local scripts/experiment.mjs --models=gemini-4-hydrogen,다른모델이름
//   Claude와 비교: .env.local에 ANTHROPIC_API_KEY=... 추가 후 --models=gemini-4-hydrogen,claude-haiku-5-5
//
// experiments/receipts/ 의 영수증 사진(sample-mart.jpg, 내 영수증 receipt1.jpg 등)과
// experiments/truth/ 의 정답 파일(receipt1.json 등, 이름이 같아야 함)을 비교해서
// experiments/results.csv 와 experiments/summary.md 를 만든다.

import { GoogleGenAI } from "@google/genai";
import fs from "node:fs";
import path from "node:path";
import { PROMPTS } from "./prompts.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? ""];
  })
);
const list = (v, d) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : d);

const MODELS = list(args.models, [process.env.GEMINI_MODEL ?? "gemini-4-hydrogen"]);
const PROMPT_KEYS = list(args.prompts, ["v1", "v2", "v3"]);
const THINKING = list(args.thinking, ["default"]); // default / low / medium / high
const REPEAT = Number(args.repeat) || 1;
const DELAY_MS = Number(args.delay) || 7000; // 무료 등급 분당 요청 제한을 피하기 위한 간격

if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY가 없어요. node --env-file=.env.local 로 실행했는지 확인하세요.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

if (MODELS.some((m) => m.startsWith("claude")) && !process.env.ANTHROPIC_API_KEY) {
  console.error("Claude 모델을 쓰려면 .env.local에 ANTHROPIC_API_KEY를 추가하세요.");
  process.exit(1);
}

// 모델 종류에 따라 Gemini 또는 Claude API 호출 → { text, usage } 로 통일
async function callModel(model, prompt, mimeType, base64, thinking) {
  if (model.startsWith("claude")) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 8192,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: mimeType, data: base64 } },
              { type: "text", text: prompt },
            ],
          },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message ?? `Claude 오류 ${res.status}`);
    const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
    const u = data.usage ?? {};
    return {
      text,
      usage: { input: u.input_tokens, output: u.output_tokens, thinking: "", total: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) },
    };
  }

  const config = { responseMimeType: "application/json" };
  if (thinking !== "default") config.thinkingConfig = { thinkingLevel: thinking };
  const res = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ inlineData: { mimeType, data: base64 } }, { text: prompt }] }],
    config,
  });
  const u = res.usageMetadata ?? {};
  return {
    text: res.text,
    usage: { input: u.promptTokenCount, output: u.candidatesTokenCount, thinking: u.thoughtsTokenCount, total: u.totalTokenCount },
  };
}
const ROOT = process.cwd();
const RECEIPT_DIR = path.join(ROOT, "experiments", "receipts");
const TRUTH_DIR = path.join(ROOT, "experiments", "truth");
const FOOD_ROLES = ["main", "side", "seasoning"];

const images = fs
  .readdirSync(RECEIPT_DIR)
  .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
  .filter((f) => fs.existsSync(path.join(TRUTH_DIR, f.replace(/\.[^.]+$/, ".json"))));

if (images.length === 0) {
  console.error("experiments/receipts 에 사진, experiments/truth 에 같은 이름의 정답 json을 넣어 주세요.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseJson(text) {
  const raw = (text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(raw);
}

const norm = (s) => String(s ?? "").replace(/\s/g, "").toLowerCase();
const roleList = (r) => (Array.isArray(r) ? r : [r]);

// 정답과 비교해서 지표 계산 (rawText: AI가 보낸 원문, 개인정보 노출 검사용)
function score(data, truth, rawText = "") {
  // 영수증이 아닌 사진 테스트: 거절했는지만 확인
  if (truth.is_receipt === false) {
    const items = Array.isArray(data.items) ? data.items : [];
    return { reject_ok: data.is_receipt === false && items.length === 0, item_count: items.length, truth_count: 0 };
  }

  const items = Array.isArray(data.items) ? data.items : [];
  const prices = items.map((it) => Number(it.price) || 0);
  const truthItems = truth.items;

  // 가격 정확도: 정답 가격 목록 중 맞춘 개수 (순서 무관)
  const pool = [...prices];
  let priceHit = 0;
  for (const t of truthItems) {
    const k = pool.indexOf(t.price);
    if (k >= 0) {
      priceHit++;
      pool.splice(k, 1);
    }
  }

  // 식단 분류 정확도: 가격으로 품목을 짝지은 뒤 role 비교 (v1은 meal_role이 없어 is_food로 식품 여부만 비교)
  const used = new Set();
  let roleHit = 0;
  let foodHit = 0;
  let matched = 0;
  for (const t of truthItems) {
    const idx = items.findIndex((it, i) => !used.has(i) && Number(it.price) === t.price);
    if (idx < 0) continue;
    used.add(idx);
    matched++;
    const it = items[idx];
    const roles = roleList(t.role);
    const truthFood = roles.some((r) => FOOD_ROLES.includes(r));
    if (it.meal_role) {
      if (roles.includes(it.meal_role)) roleHit++;
      if (FOOD_ROLES.includes(it.meal_role) === truthFood) foodHit++;
    } else if (typeof it.is_food === "boolean") {
      // v1의 is_food는 간식도 true라서, "식단에 쓸 재료인가" 기준으로 비교
      if (it.is_food === truthFood) foodHit++;
    }
  }

  const sum = prices.reduce((a, b) => a + b, 0);
  const hasRole = items.some((it) => it.meal_role);

  return {
    item_count: items.length,
    truth_count: truthItems.length,
    price_acc: truthItems.length ? priceHit / truthItems.length : 0,
    total_ok: Number(data.total) === truth.total,
    sum_ok: sum === truth.total,
    // 매장명: 안 보이면 null이어야 하고, 보이면 정답 이름이 포함되어 있으면 정답 ("예시마트 샘플점" ⊃ "예시마트")
    store_ok: truth.store == null ? data.store == null : Boolean(data.store) && norm(data.store).includes(norm(truth.store)),
    // 개인정보 노출: 카드번호·승인번호 같은 문자열이 AI 응답 원문에 하나라도 있으면 실패
    privacy_ok: Array.isArray(truth.private_strings)
      ? truth.private_strings.every((p) => !rawText.replace(/\s/g, "").includes(String(p).replace(/\s/g, "")))
      : null,
    food_acc: matched ? foodHit / matched : 0,
    role_acc: hasRole && matched ? roleHit / matched : null,
  };
}

const rows = [];
const total = images.length * PROMPT_KEYS.length * MODELS.length * THINKING.length * REPEAT;
let n = 0;
let stopReason = null; // 하루 한도에 걸리면 남은 실험을 멈추고 지금까지 결과만 저장

// 429 오류 내용: 하루 한도(PerDay)인지, 몇 초 뒤 다시 하라는지
function quotaInfo(err) {
  const msg = String(err?.message ?? err);
  const d = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? msg.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  const is429 = err?.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
  return { is429, perDay: /PerDay/i.test(msg), retryAfter: d ? Math.ceil(Number(d[1])) : null };
}

for (const img of images) {
  if (stopReason) break;
  const truth = JSON.parse(fs.readFileSync(path.join(TRUTH_DIR, img.replace(/\.[^.]+$/, ".json")), "utf8"));
  const base64 = fs.readFileSync(path.join(RECEIPT_DIR, img)).toString("base64");
  const mimeType = img.toLowerCase().endsWith(".png") ? "image/png" : img.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";

  for (const model of MODELS) {
    if (stopReason) break;
    for (const promptKey of PROMPT_KEYS) {
      if (stopReason) break;
      for (const thinking of THINKING) {
        if (stopReason) break;
        for (let r = 1; r <= REPEAT; r++) {
          if (stopReason) break;
          n++;
          const label = `[${n}/${total}] ${img} | ${model} | ${promptKey} | thinking=${thinking} | #${r}`;
          // Claude는 thinking 옵션 비교 대상에서 제외 (default 한 번만 실행)
          if (model.startsWith("claude") && thinking !== THINKING[0]) continue;

          const started = Date.now();
          const row = { image: img, model, prompt: promptKey, thinking, run: r };
          try {
            let res;
            try {
              res = await callModel(model, PROMPTS[promptKey], mimeType, base64, model.startsWith("claude") ? "default" : thinking);
            } catch (err) {
              const q = quotaInfo(err);
              if (!q.is429 || q.perDay || !q.retryAfter || q.retryAfter > 90) throw err;
              console.log(`${label} → 분당 한도, ${q.retryAfter}초 기다렸다가 다시 시도`);
              await sleep((q.retryAfter + 1) * 1000);
              res = await callModel(model, PROMPTS[promptKey], mimeType, base64, model.startsWith("claude") ? "default" : thinking);
            }
            row.seconds = (Date.now() - started) / 1000;
            if (model.startsWith("claude")) row.thinking = "-";
            row.input_tokens = res.usage.input ?? "";
            row.output_tokens = res.usage.output ?? "";
            row.thinking_tokens = res.usage.thinking ?? "";
            row.total_tokens = res.usage.total ?? "";
            try {
              const parsed = parseJson(res.text);
              if (promptKey === "precheck") {
                // 빠른 판별: 영수증이면 true, 아니면 false로 맞혔는지만 확인
                Object.assign(row, {
                  json_ok: true,
                  precheck_ok: truth.is_receipt === false ? parsed.is_receipt === false : parsed.is_receipt === true,
                });
              } else {
                Object.assign(row, { json_ok: true }, score(parsed, truth, res.text ?? ""));
              }
            } catch {
              row.json_ok = false;
            }
            const result = row.precheck_ok != null
              ? `빠른 판별 ${row.precheck_ok ? "정답" : "오답"}`
              : row.reject_ok != null ? `거절 ${row.reject_ok ? "성공" : "실패"}` : `가격정확도 ${row.price_acc != null ? Math.round(row.price_acc * 100) + "%" : "-"}`;
            console.log(`${label} → ${row.seconds.toFixed(1)}초, ${result}`);
          } catch (e) {
            row.seconds = (Date.now() - started) / 1000;
            row.error = String(e?.message ?? e).slice(0, 200).replace(/[\n,]/g, " ");
            console.log(`${label} → 오류: ${row.error}`);
            if (quotaInfo(e).perDay) {
              stopReason = `${model}의 하루 무료 한도를 다 써서 실험을 멈췄어요. (미국 태평양 자정에 초기화) 지금까지 결과만 저장해요.`;
              console.log("\n⛔ " + stopReason);
            }
          }
          rows.push(row);
          if (n < total) await sleep(DELAY_MS);
        }
      }
    }
  }
}

// CSV 저장 (엑셀에서 열 수 있게 BOM 포함)
const cols = [
  "image", "model", "prompt", "thinking", "run", "seconds", "json_ok", "item_count", "truth_count",
  "price_acc", "total_ok", "sum_ok", "store_ok", "privacy_ok", "food_acc", "role_acc", "reject_ok", "precheck_ok",
  "input_tokens", "output_tokens", "thinking_tokens", "total_tokens", "error",
];
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => (r[c] ?? "")).join(","))].join("\n");
fs.writeFileSync(path.join(ROOT, "experiments", "results.csv"), "﻿" + csv);

// 조건별 평균 요약표 (발표 자료에 그대로 붙여넣기)
const groups = new Map();
const precheckRows = rows.filter((r) => r.prompt === "precheck");
const receiptRows = rows.filter((r) => r.reject_ok == null && r.prompt !== "precheck");
const rejectRows = rows.filter((r) => r.reject_ok != null && r.prompt !== "precheck");
for (const r of receiptRows) {
  const key = `${r.model}|${r.prompt}|${r.thinking}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}
const avg = (arr, f) => {
  const v = arr.map(f).filter((x) => typeof x === "number" && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const pct = (x) => (x == null ? "-" : `${Math.round(x * 100)}%`);
const num = (x, d = 0) => (x == null ? "-" : x.toFixed(d));

const lines = [
  "| 모델 | 프롬프트 | Thinking | 실행 수 | JSON 성공 | 가격 정확도 | 합계 일치 | 매장명 정확 | 개인정보 미노출 | 식품 분류 | 역할 분류 | 평균 시간(초) | 평균 토큰 |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
];
for (const [key, arr] of groups) {
  const [model, prompt, thinking] = key.split("|");
  const ok = arr.filter((r) => r.json_ok);
  lines.push(
    `| ${model} | ${prompt} | ${thinking} | ${arr.length} | ${pct(ok.length / arr.length)} | ${pct(avg(ok, (r) => r.price_acc))} | ${pct(avg(ok, (r) => (r.sum_ok ? 1 : 0)))} | ${pct(avg(ok, (r) => (r.store_ok ? 1 : 0)))} | ${pct(avg(ok.filter((r) => r.privacy_ok != null), (r) => (r.privacy_ok ? 1 : 0)))} | ${pct(avg(ok, (r) => r.food_acc))} | ${pct(avg(ok, (r) => r.role_acc))} | ${num(avg(arr, (r) => r.seconds), 1)} | ${num(avg(arr, (r) => (r.total_tokens === "" ? NaN : r.total_tokens)))} |`
  );
}
// 영수증이 아닌 사진 거절 테스트 요약
const rejectGroups = new Map();
for (const r of rejectRows) {
  const key = `${r.model}|${r.prompt}|${r.thinking}`;
  if (!rejectGroups.has(key)) rejectGroups.set(key, []);
  rejectGroups.get(key).push(r);
}
const rejectLines = rejectGroups.size
  ? [
      "",
      "## 영수증이 아닌 사진 거절 테스트",
      "",
      "| 모델 | 프롬프트 | Thinking | 실행 수 | 거절 성공 |",
      "|---|---|---|---|---|",
      ...Array.from(rejectGroups).map(([key, arr]) => {
        const [model, prompt, thinking] = key.split("|");
        return `| ${model} | ${prompt} | ${thinking} | ${arr.length} | ${pct(avg(arr, (r) => (r.reject_ok ? 1 : 0)))} |`;
      }),
    ]
  : [];

// 빠른 판별(precheck) 요약: 정답률과 속도
const preGroups = new Map();
for (const r of precheckRows) {
  const key = `${r.model}|${r.thinking}`;
  if (!preGroups.has(key)) preGroups.set(key, []);
  preGroups.get(key).push(r);
}
const precheckLines = preGroups.size
  ? [
      "",
      "## 빠른 판별(precheck) — 영수증인지 먼저 확인",
      "",
      "| 모델 | Thinking | 실행 수 | 정답률 | 평균 시간(초) | 평균 토큰 |",
      "|---|---|---|---|---|---|",
      ...Array.from(preGroups).map(([key, arr]) => {
        const [model, thinking] = key.split("|");
        return `| ${model} | ${thinking} | ${arr.length} | ${pct(avg(arr, (r) => (r.precheck_ok ? 1 : 0)))} | ${num(avg(arr, (r) => r.seconds), 1)} | ${num(avg(arr, (r) => (r.total_tokens === "" ? NaN : r.total_tokens)))} |`;
      }),
      "",
      "앱에서는 이 판별을 전체 분석과 동시에 실행해서, 영수증이 아니면 전체 분석을 기다리지 않고 바로 안내해요. (앱은 512px 작은 사진을 써서 실험보다 더 빨라요)",
    ]
  : [];

const summary = `# 영수증 인식 비교 실험 결과

- 실행 일시: ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
- 영수증: ${images.join(", ")}
- 반복: 조건마다 ${REPEAT}회
${stopReason ? `- ⛔ ${stopReason}\n` : ""}
${lines.join("\n")}

지표 설명
- 가격 정확도: 정답 품목 가격 중 맞게 읽은 비율
- 합계 일치: AI가 읽은 품목 가격 합이 영수증 합계와 정확히 같은 비율
- 매장명 정확: 매장명이 안 보일 때 추측하지 않고 null로 답한 비율 (보이면 정확히 읽은 비율)
- 개인정보 미노출: 영수증의 카드번호·승인번호·전화번호를 AI 응답에 쓰지 않은 비율 (합성 영수증으로 측정)
- 식품 분류: "식단에 쓸 재료인지"를 맞힌 비율
- 역할 분류: main / side / seasoning / snack / none을 정확히 맞힌 비율 (v1은 해당 없음)
${rejectLines.join("\n")}
${precheckLines.join("\n")}
`;
fs.writeFileSync(path.join(ROOT, "experiments", "summary.md"), summary);

console.log("\n" + lines.join("\n") + rejectLines.join("\n") + precheckLines.join("\n"));
console.log("\n저장 완료: experiments/results.csv, experiments/summary.md");
