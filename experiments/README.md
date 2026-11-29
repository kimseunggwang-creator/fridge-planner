# 비교 실험 방법

실험은 두 가지예요. 결과 표(`summary.md`, `plan-summary.md`)를 README와 발표 자료에 그대로 붙여넣으면 돼요.

---

## 실험 1. 영수증 인식 (`scripts/experiment.mjs`)

### 데이터
- `receipts/sample-*.jpg` + `truth/sample-*.json`: **합성 영수증 3장** (마트·편의점·시장). 가상의 매장·상품이라 정답이 정확하고 개인정보가 없어요. 가짜 카드번호·승인번호·전화번호가 찍혀 있어서 **AI가 개인정보를 결과에 쓰는지** 검사할 수 있어요.
- 내 실제 영수증: `receipts/receipt2.jpg`처럼 넣고, `truth/receipt2.json`에 정답을 적어요. (`truth/receipt1.json`이 예시)
  - role: `main`(조리 주재료) / `side`(곁들임: 우유·과일 등) / `seasoning`(양념) / `snack`(간식·음료) / `none`(식품 아님). 애매하면 `["main", "side"]`처럼 여러 개 허용
  - store: 영수증에 매장명이 보이면 그 이름, 안 보이면 `null`
  - **실제 영수증 사진은 `.gitignore`로 GitHub에 올라가지 않아요** (개인정보 보호). 합성 영수증만 공개돼요.
- 영수증이 아닌 사진 거절 테스트: 음식·풍경 사진을 `receipts/not-receipt1.jpg`로 넣으면 돼요. (정답 파일은 이미 있음)

### 실행 (Codespaces 터미널)
```
node --env-file=.env.local scripts/experiment.mjs --thinking=low,high
```
- 프롬프트 v1·v2·v3 비교는 기본으로 들어가요.
- 같은 조건 반복(결과가 매번 다른지 확인): `--repeat=3`
- 빠른 판별(앱이 전체 분석과 동시에 돌리는 "영수증인지" 확인)의 정답률·속도: `--prompts=v3,precheck`
- 다른 Gemini 모델: 먼저 `node --env-file=.env.local scripts/list-models.mjs`로 이름 확인 → `--models=gemini-4-hydrogen,다른모델이름`
- Claude와 비교: console.anthropic.com에서 키 발급(크레딧 결제 필요) → `.env.local`에 `ANTHROPIC_API_KEY=키` 추가 → `--models=gemini-4-hydrogen,claude-haiku-5-5 --prompts=v3`
- 무료 등급의 분당 요청 제한 때문에 요청 사이에 7초씩 쉬어요. 사진 4장 × 프롬프트 3개 × thinking 2개면 약 5-10분.
- ⚠️ 요청 수 = 사진 수 × 프롬프트 수 × thinking 수 × 반복 수예요. 위 예시는 24회라서, 하루 한도가 작은 모델은 하루에 다 못 돌릴 수 있어요. AI Studio의 비율 제한 화면에서 하루 한도(RPD)를 먼저 확인하세요.
- 분당 한도에 걸리면 오류에 적힌 시간만큼 기다렸다가 한 번 더 시도하고, 하루 한도에 걸리면 자동으로 멈추고 그때까지 결과를 저장해요.

### 지표
가격 정확도, 합계 일치, 매장명 정확(안 보이면 추측하지 않음), 개인정보 미노출, 식품 분류, 역할 분류, 거절 성공률, 빠른 판별 정답률, 평균 시간, 평균 토큰

---

## 실험 2. 식단 생성 (`scripts/plan-experiment.mjs`)

앱의 `/api/plan`을 그대로 호출해서, 실제 사용자와 같은 경로(생성 → 코드 검증 → 자동 재요청)를 측정해요.

### 실행
1. 터미널 1: `npm run dev` (켜 둔 채로)
2. 터미널 2:
```
node scripts/plan-experiment.mjs --thinking=low,high
```
- 기본 비교: 프롬프트 basic(규칙 없이 요청만) vs final(앱의 최종 프롬프트)
- 케이스: `plan-cases/*.json` (실제 영수증 3일, 알레르기·아침 생략, 합성 마트 5일, 2인)
- 일부만: `--cases=real-3days,mart-5days`, 반복: `--repeat=2`
- 실험용 설정 바꾸기는 개발 모드(npm run dev)에서만 허용돼요. 배포된 앱에서는 무시돼요.

### 지표
- **1차 통과율**: AI 첫 답이 바로 앱 검증을 통과한 비율
- **최종 통과율**: 자동 재요청 후 통과한 비율 → 1차와의 차이가 "검증 + 재요청" 구조의 효과
- 평균 시도 수, 1차/최종 평균 문제 수, 평균 AI 시간

---

## 발표에 쓰는 법
- 표 2개 + "그래서 무엇을 골랐는가" 한 줄씩
  - 예: "v3 + thinking low: 정확도는 high와 비슷하고 시간은 1/3 → low 선택"
  - 예: "final 프롬프트 1차 통과율 OO% → 재요청 후 OO%"
- 개인정보 미노출과 거절 성공률은 "책임 있는 AI" 슬라이드에 사용
