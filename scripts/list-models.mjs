// 내 API 키로 쓸 수 있는 Gemini 모델 목록 보기 (비교 실험에 넣을 모델 고르기)
// 사용법: node --env-file=.env.local scripts/list-models.mjs

import { GoogleGenAI } from "@google/genai";

if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY가 없어요. node --env-file=.env.local 로 실행했는지 확인하세요.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pager = await ai.models.list();
const rows = [];
for await (const m of pager) {
  const actions = m.supportedActions ?? [];
  if (actions.length && !actions.includes("generateContent")) continue;
  rows.push({ name: String(m.name ?? "").replace(/^models\//, ""), 설명: (m.displayName ?? "").slice(0, 40) });
}
rows.sort((a, b) => a.name.localeCompare(b.name));
console.table(rows);
console.log("\n실험에 넣을 때: --models=gemini-4-hydrogen,위 목록의 이름");
console.log("무료 등급에서 쓸 수 없는 모델은 실험 중 오류로 기록돼요.");
