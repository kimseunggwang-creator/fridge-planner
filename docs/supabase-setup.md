# 회원가입 설정 (Supabase + Gmail)

회원가입·로그인 정보는 무료 회원 서버(Supabase)에 저장하고, 인증번호 메일은 내 Gmail로 보낸다.
앱 코드는 패키지 설치 없이 Supabase Auth REST API를 직접 부른다 (`lib/supabase.ts`).

> Supabase·Google 화면의 메뉴 이름은 조금 다를 수 있다.

## 1. Supabase 프로젝트 만들기
1. https://supabase.com → GitHub 계정으로 가입 → **New project**
2. 이름: `fridge-planner`, Database Password: 아무 긴 비밀번호(따로 쓸 일 없음)
3. **Region: Northeast Asia (Seoul)** ← 개인정보 처리방침에 "서울 리전"으로 적어 둠
4. 만들어질 때까지 1-2분 기다림

## 2. 키를 .env.local에 넣기
Project Settings → **API Keys** (또는 Data API)에서
```
SUPABASE_URL=https://프로젝트ID.supabase.co
SUPABASE_ANON_KEY=sb_publishable_…   (또는 anon public 키 eyJ…)
SUPABASE_SERVICE_ROLE_KEY=sb_secret_… (또는 service_role 키 eyJ…)  ← 회원 탈퇴에 필요, 절대 공개 금지
```
세 키 모두 서버에서만 쓰고 브라우저로 보내지 않는다. Vercel에 배포할 때도 같은 이름으로 Environment Variables에 넣는다.

## 3. 이메일 인증 켜기
Authentication → **Sign In / Providers → Email**
- Enable Email provider: 켬
- **Confirm email: 켬** (인증번호를 입력해야 가입 완료)
- Minimum password length: 8

## 4. 메일 내용을 "인증번호"로 바꾸기
Authentication → **Emails → Templates**

**Confirm signup**
- Subject: `[냉장고 플래너] 가입 인증번호`
- Body:
```html
<h2>냉장고 플래너 가입 인증번호</h2>
<p>아래 인증번호를 앱에 입력해 주세요.</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>1시간 동안 쓸 수 있어요. 직접 요청하지 않았다면 이 메일은 무시하세요.</p>
```

**Reset Password**
- Subject: `[냉장고 플래너] 비밀번호 찾기 인증번호`
- Body:
```html
<h2>비밀번호 찾기 인증번호</h2>
<p>아래 인증번호와 새 비밀번호를 앱에 입력해 주세요.</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>직접 요청하지 않았다면 이 메일은 무시하세요. 비밀번호는 바뀌지 않아요.</p>
```

## 5. Gmail로 메일 보내기 (SMTP)
Supabase 기본 메일은 시간당 2통, 그리고 Supabase 팀 멤버 주소로만 보내진다. 다른 사람이 가입하려면 꼭 설정해야 한다.

1. Google 계정 → 보안 → **2단계 인증** 켜기
2. Google 계정 → 보안 → **앱 비밀번호** → 이름 `supabase` → 16자리 비밀번호 복사 (띄어쓰기 없이)
3. Supabase → Authentication → **Emails → SMTP Settings** → Enable custom SMTP
   - Sender email: 내 Gmail 주소 / Sender name: `냉장고 플래너`
   - Host: `smtp.gmail.com` / Port: `465`
   - Username: 내 Gmail 주소 / Password: 2에서 복사한 앱 비밀번호
4. Authentication → **Rate Limits** → 시간당 이메일 수를 30 → 100 정도로 올림

## 6. 확인
`npm run dev` → 로그인 화면에 **회원가입** 버튼이 보이면 연결 성공.
가입 → 메일로 온 숫자 입력 → 바로 로그인. 터미널에 `[SUPABASE] … 오류코드`가 보이면 그 코드를 보고 설정을 확인한다.

| 터미널 오류 코드 | 원인 |
|---|---|
| `email_address_not_authorized` | 5번(SMTP) 설정 안 함 |
| `over_email_send_rate_limit` | 메일 발송 한도 → 5-4 |
| `bad_key` / 401 | 2번 키를 잘못 붙여 넣음 |
| 인증번호 대신 링크가 옴 | 4번 템플릿 저장 안 함 |
