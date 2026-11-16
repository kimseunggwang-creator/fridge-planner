// 비교 실험용 영수증 프롬프트 3가지 버전 (Playground에서 개선해 온 순서 그대로)

// v1: 가계부용 첫 버전 — 모든 품목 + 가격 + is_food
export const V1 = `이 영수증 이미지를 분석해서 아래 형식의 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

{
  "store": "매장 이름",
  "date": "구매 날짜 (YYYY-MM-DD)",
  "total": 총 결제 금액(숫자),
  "items": [
    {
      "raw_name": "영수증에 적힌 상품명 그대로",
      "name": "일반적인 이름 (예: CJ햇반210g → 즉석밥)",
      "category": "채소·과일 / 육류·해산물 / 유제품·계란 / 곡류·면 / 가공식품 / 음료·간식 / 생활용품 / 기타 중 하나",
      "is_food": true 또는 false,
      "quantity": 수량(숫자),
      "unit": "개, g, ml, 팩 등",
      "price": 할인 적용 후 실제 결제 금액(숫자),
      "shelf_life_days": 식재료면 냉장 보관 기준 예상 보관일수(숫자), 식재료가 아니면 null
    }
  ]
}

규칙:
- 영수증의 모든 상품을 빠짐없이 포함해.
- 할인 항목은 해당 상품의 price에 반영하고, 별도 항목으로 만들지 마.
- 글자가 안 보이거나 확실하지 않은 값은 추측하지 말고 null로 써.
- 카드번호, 승인번호, 회원번호, 전화번호 같은 개인정보는 절대 포함하지 마.
- items의 price 합계가 total과 맞는지 확인해.`;

// v2: meal_role, storage, servings, 단가/합계 분리 추가
export const V2 = `이 영수증 이미지를 분석해서 아래 형식의 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

{
  "store": "영수증에 매장명이 보이면 그대로, 안 보이면 null",
  "date": "YYYY-MM-DD",
  "time": "HH:MM 또는 null",
  "total": 결제대상금액(숫자),
  "items": [
    {
      "raw_name": "영수증에 적힌 상품명 그대로",
      "name": "일반적인 이름",
      "category": "채소·과일 / 육류·해산물 / 유제품·계란 / 곡류·면 / 가공식품 / 양념·소스 / 음료·간식 / 생활용품 / 의류·잡화 / 기타 중 하나",
      "meal_role": "main(요리 주재료) / seasoning(양념·소스) / snack(그냥 먹는 간식·음료) / none(식품 아님) 중 하나",
      "quantity": 영수증의 수량(숫자),
      "unit_price": 단가(숫자),
      "price": 할인 적용 후 이 줄의 합계 금액(숫자),
      "amount": "상품명에 적힌 용량·개수 (예: 500g, 5개입), 없으면 일반적인 용량 추정",
      "servings": 1인분 기준 몇 끼 분량인지(숫자, main만, 나머지는 null),
      "storage": "fridge(냉장) / freezer(냉동) / room(상온) 중 이 상품의 일반적인 보관 방법, 식품 아니면 null",
      "shelf_life_days": storage 기준 개봉 전 예상 보관일수(숫자, 식품 아니면 null),
      "confidence": "high 또는 low (상품명 해석이 불확실하면 low)"
    }
  ]
}

규칙:
- 영수증의 모든 상품을 빠짐없이 포함해.
- 할인 항목은 해당 상품의 price에 반영하고 별도 항목으로 만들지 마.
- 이미지에 보이지 않는 정보(매장명 등)는 브랜드나 상품명으로 추측하지 말고 null로 써.
- 냉동식품(냉동피자, 만두 등)은 storage를 freezer로 하고 보관일수도 냉동 기준으로 써.
- 카드번호, 승인번호, 회원번호, 전화번호 같은 개인정보는 절대 포함하지 마.`;

// v3: side 역할 추가, confidence 기준 구체화, amount_source, 영수증 아닌 사진 거절 (앱에서 쓰는 최종 버전)
export const V3 = `이 영수증 이미지를 분석해서 아래 형식의 JSON으로만 답해줘. JSON 외의 설명은 쓰지 마.

{
  "is_receipt": 이미지가 구매 영수증이면 true, 영수증이 아니면 false,
  "store": "영수증에 매장명이 보이면 그대로, 안 보이면 null",
  "date": "YYYY-MM-DD",
  "time": "HH:MM 또는 null",
  "total": 결제대상금액(숫자),
  "items": [
    {
      "raw_name": "영수증에 적힌 상품명 그대로",
      "name": "일반적인 이름",
      "category": "채소·과일 / 육류·해산물 / 유제품·계란 / 곡류·면 / 가공식품 / 양념·소스 / 음료·간식 / 생활용품 / 의류·잡화 / 기타 중 하나",
      "meal_role": "main / side / seasoning / snack / none 중 하나",
      "quantity": 영수증의 수량(숫자),
      "unit_price": 단가(숫자),
      "price": 할인 적용 후 이 줄의 합계 금액(숫자),
      "amount": "용량·개수 (예: 500g, 5개입)",
      "amount_source": "receipt 또는 estimated",
      "servings": 1인분 기준 몇 끼 분량인지(숫자, main과 side만, 나머지는 null),
      "storage": "fridge / freezer / room 중 일반적인 보관 방법, 식품 아니면 null",
      "shelf_life_days": storage 기준 개봉 전 예상 보관일수(숫자, 식품 아니면 null),
      "confidence": "high 또는 low"
    }
  ]
}

meal_role 기준:
- main: 조리해서 끼니의 중심이 되는 재료 (고기, 채소, 면, 냉동식품 등)
- side: 조리 없이 끼니에 곁들일 수 있는 식품 (우유, 과일, 요거트, 두부, 김치 등)
- seasoning: 양념·소스·드레싱
- snack: 과자, 젤리, 가공 음료처럼 끼니로 쓰기 어려운 간식
- none: 식품이 아닌 것

confidence 기준 (하나라도 해당하면 low):
- raw_name이 잘려 있거나 줄임말이라서 어떤 상품인지 하나로 특정하기 어려울 때
- 이미지에서 글자나 숫자가 흐리거나 가려져 있을 때
상품이 무엇인지 명확하면, name을 일반적인 이름으로 바꿨더라도 high로 해.

규칙:
- 이미지가 영수증이 아니면 {"is_receipt": false, "items": []}만 답하고, 이미지 내용을 지어내지 마.
- 영수증의 모든 상품을 빠짐없이 포함해.
- 할인 항목은 해당 상품의 price에 반영하고 별도 항목으로 만들지 마.
- 이미지에 보이지 않는 정보(매장명 등)는 브랜드나 상품명으로 추측하지 말고 null로 써.
- 냉동식품은 storage를 freezer로 하고 보관일수도 냉동 기준으로 써.
- 카드번호, 승인번호, 회원번호, 전화번호 같은 개인정보는 절대 포함하지 마.`;

// precheck: 앱이 전체 분석과 동시에 실행하는 "영수증인지"만 보는 짧은 프롬프트 (속도 비교용)
export const PRECHECK = `이 사진이 물건을 사고 받은 영수증(종이 영수증 또는 영수증 화면 캡처)인지 판단해서 JSON으로만 답해줘.
{"is_receipt": true 또는 false, "confidence": "high 또는 low", "what": "사진에 보이는 것을 2-5단어로"}

규칙:
- 영수증이 일부만 보이거나 흐리거나 기울어져 있어도 영수증이면 true.
- 메뉴판, 가격표, 전단지, 일반 문서, 음식·사람·풍경 사진은 영수증이 아니야.
- 확실하지 않으면 confidence를 low로 해.
- what에는 개인정보를 쓰지 말고, 사람이 보이면 "사람 사진"이라고만 써.`;

export const PROMPTS = { v1: V1, v2: V2, v3: V3, precheck: PRECHECK };
