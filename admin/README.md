# 크루즈 예약 ERP — 어드민 웹앱

직원 전용. 행사(항차) 생성, 예약(레이블) 생성 및 한글 명단 입력, 여권 업로드 링크 발급,
제출 현황 확인을 담당한다. Supabase Auth로 로그인하며, 이벤트/예약/명단은 Supabase에
직접(RLS 보호 하에) 읽고 쓴다. 여권 업로드 링크 발급만은 `backend/`의
`/api/admin/bookings/:bookingId/link`를 거친다.

## 설정

`js/config.js`의 값을 실제 배포 환경에 맞게 채운다.

```js
const CONFIG = {
  SUPABASE_URL: 'https://xxxx.supabase.co',   // Supabase 프로젝트 URL
  SUPABASE_ANON_KEY: '...',                    // anon key (공개되어도 안전 — RLS로 보호됨)
  API_BASE_URL: 'https://api.suppliers.thewavekorea.com', // backend/ 배포 주소
  FRONTEND_BASE_URL: 'https://suppliers.thewavekorea.com/passport-capture/', // 고객용 앱 주소
};
```

**`service_role` 키는 여기 절대 넣지 않는다** — 그 키는 RLS를 우회하므로 백엔드 서버
환경변수(`backend/.env`)에만 존재해야 한다.

## 사전 준비

1. `supabase/schema.sql`을 Supabase 프로젝트에 적용
2. Authentication에서 직원 계정을 수동으로 생성(공개 가입 비활성화 상태 유지)
3. Storage에 `erp-files` 버킷 생성 (요금표 첨부파일 저장용)

## 로컬 실행

정적 파일이므로 아무 정적 서버로 열면 된다:

```bash
cd admin
python3 -m http.server 8000
# http://localhost:8000 접속 후 직원 계정으로 로그인
```

## 사용 흐름

1. 로그인 → **새 행사 생성**: 상품명/선사/항로/출발일/정원/요금표 첨부
2. 행사 클릭 → **예약 레이블 생성**: 대표예약자/연락처/인원/캐빈/한글명단 입력
3. 저장하면 자동으로 업로드 링크가 발급된다 — 복사해서 대표 예약자에게 전달
4. 행사 상세 화면에서 예약별 "명단 제출" 진행률(N/전체)을 확인할 수 있다
