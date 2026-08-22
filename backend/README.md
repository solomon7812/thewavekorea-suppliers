# 크루즈 예약 ERP 백엔드

여권 사진을 Naver Clova OCR로 인식하고, ICAO 9303 MRZ 체크섬으로 자체 검증한 뒤,
Supabase(Postgres)의 예약(`bookings`)·명단(`booking_roster`) 정보와 대조해 `passengers`
테이블에 적재하는 API 서버. Notion에는 보조 열람용으로만 동기화한다. 상세 아키텍처는
`../docs/ARCHITECTURE.md`, DB 스키마는 `../supabase/schema.sql` 참고.

## 설치 및 로컬 실행

```bash
cd backend
npm install
cp .env.example .env   # 값 채워넣기
npm run dev
```

## 테스트

```bash
npm test
```

MRZ 체크섬(`mrzParser.test.js`), 발급일 추출(`passportDateExtract.test.js`), 명단 매칭
(`passengerMatch.test.js`) 로직을 단위 테스트로 검증한다.

## Supabase 초기 설정

1. Supabase 프로젝트 생성 후 `supabase/schema.sql`을 SQL Editor에서 실행한다.
2. Authentication에서 **공개 가입(sign-up)을 비활성화**하고, 직원 계정만 수동으로 초대한다
   (RLS는 "인증된 사용자 = 직원"을 전제로 하므로, 외부인이 가입 가능한 상태로 두면 안 된다).
3. Storage에 `erp-files` 버킷을 생성한다 (요금표 첨부파일용, 비공개 권장).

## 환경변수 (`.env`)

`.env.example` 참고. 운영 배포 시 `.env` 파일 대신 클라우드 Secrets Manager(NCP Secret
Manager 등)로 주입할 것 — 특히 `FIELD_ENCRYPTION_KEY_BASE64`, `CLOVA_OCR_SECRET_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `NOTION_API_KEY`.

`FIELD_ENCRYPTION_KEY_BASE64` 생성:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## API

### `GET /api/booking/:token`

고객이 링크를 열었을 때 첫 화면("예약자 정보 확인")에 필요한 정보를 반환한다 — 대표
예약자/연락처/인원/캐빈/한글명단. 여권 등 민감정보는 포함하지 않는다.

### `POST /api/passport/ocr` (multipart/form-data)

- `token`: 예약(레이블)별로 발급된 1회성 토큰
- `passportImage`: 여권 사진 파일 (JPEG/PNG/HEIC, 최대 10MB)

여권 사진을 인식해 구조화된 필드와 검증 결과(MRZ 체크섬, 발급일 신뢰도, 발급일 논리검증)를
반환한다. 이미지는 응답 즉시 암호화되어 오브젝트 스토리지에 저장되고, 요청 처리 중에도
디스크에는 기록되지 않는다(메모리 처리).

### `POST /api/passport/submit` (application/json)

고객이 확인/수정한 승객 1인의 최종 정보를 제출받아 서버 재검증 후 `passengers`에
upsert하고(업무 순서 6: 레이블 내 정보 업데이트), 명단 대조(업무 순서 5) 결과를
`match_status`로 기록한 뒤 Notion에도 동기화한다. `rosterId`가 있으면 그 사람 재제출 시
갱신되고, 없으면("명단에 없는 인원") 새 행으로 추가된다. 명단 전원이 제출을 마치면
토큰이 자동으로 잠긴다.

### `POST /api/admin/bookings/:bookingId/link` (직원 전용, Bearer 인증)

어드민 웹앱이 예약 생성 직후 호출해 1회성 업로드 링크를 발급한다. `Authorization: Bearer
<Supabase access_token>` 헤더가 필요하며, 백엔드가 그 토큰을 Supabase에 직접 검증한다.

## 배포 전 반드시 확인할 것

1. **오브젝트 스토리지 라이프사이클 규칙**을 `OBJECT_STORAGE_TTL_DAYS`와 동일한 값으로 버킷에
   직접 설정해야 한다 (애플리케이션 코드만으로는 자동 삭제되지 않음).
2. **`clovaOcr.js`의 `FIELD_NAME_MAP`**은 실제 Clova OCR 콘솔에서 발급받은 여권 템플릿의
   응답 필드명에 맞춰 조정해야 한다.
3. **발급일 앵커 폴백(`passportDateExtract.js`)**은 Clova 응답의 `images[0].fields[]`가
   `boundingPoly.vertices` 좌표를 포함한다는 가정하에 동작한다. 실제 응답에 좌표가 없거나
   구조가 다르면 `findIssueDateNearLabel()`의 필드 접근 방식을 그에 맞게 조정할 것.
4. **Notion 데이터베이스 접근 권한**을 내부 담당자로 제한하고, 여권번호 컬럼이 포함된 뷰를
   외부 공유 링크로 노출하지 않도록 워크스페이스 설정을 점검할 것.
5. **CORS**: `ALLOWED_ORIGINS`에 고객용 프론트엔드와 어드민 웹앱 도메인을 모두 등록할 것.
6. **Supabase Auth 가입 비활성화** 여부를 다시 한 번 확인할 것 (RLS 신뢰 전제 조건).
