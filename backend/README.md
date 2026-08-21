# 여권 OCR 백엔드

여권 사진을 Naver Clova OCR로 인식하고, ICAO 9303 MRZ 체크섬으로 자체 검증한 뒤,
확정된 정보를 노션 데이터베이스에 적재하는 API 서버. 상세 아키텍처는 `../docs/ARCHITECTURE.md` 참고.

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

MRZ 체크섬 로직은 ICAO 9303 공식 예시 MRZ로 검증됨 (`test/mrzParser.test.js`).

## 환경변수 (`.env`)

`.env.example` 참고. 운영 배포 시 `.env` 파일 대신 클라우드 Secrets Manager(NCP Secret Manager, AWS
Secrets Manager 등)로 주입할 것 — 특히 `FIELD_ENCRYPTION_KEY_BASE64`, `CLOVA_OCR_SECRET_KEY`,
`NOTION_API_KEY`, `UPLOAD_TOKEN_SECRET`.

`FIELD_ENCRYPTION_KEY_BASE64` 생성:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## API

### `POST /api/passport/ocr` (multipart/form-data)

- `uploadToken`: 여행사별로 발급된 1회성 토큰
- `passportImage`: 여권 사진 파일 (JPEG/PNG/HEIC, 최대 10MB)

여권 사진을 인식해 구조화된 필드와 검증 결과(MRZ 체크섬, 발급일 논리검증)를 반환한다.
이미지는 응답 즉시 암호화되어 오브젝트 스토리지에 저장되고, 요청 처리 중에도 디스크에는
기록되지 않는다(메모리 처리).

### `POST /api/passport/submit` (application/json)

고객이 확인/수정한 최종 정보 + 연락처 + 일행/루밍 정보를 제출받아 서버 재검증 후
노션 데이터베이스에 페이지를 생성한다. 토큰은 1회만 사용 가능하다.

## 업로드 링크 발급 (여행사 담당자용)

```bash
node scripts/issue-link.js --agency="OO여행사" --group="5월 팬스타 크루즈" --groupNo=1 --sailing=2026-05-22
```

발급된 링크는 `UPLOAD_TOKEN_TTL_DAYS`(기본 7일) 후 만료되며, 제출 완료 시 즉시 재사용이 불가능해진다.

## 배포 전 반드시 확인할 것

1. **오브젝트 스토리지 라이프사이클 규칙**을 `OBJECT_STORAGE_TTL_DAYS`와 동일한 값으로 버킷에
   직접 설정해야 한다 (애플리케이션 코드만으로는 자동 삭제되지 않음).
2. **`usedTokenStore.js`는 인메모리 스텁**이다. 다중 인스턴스/서버리스 환경에서는 Redis 등
   외부 스토어로 반드시 교체할 것 — 그렇지 않으면 토큰 1회성 제한이 무력화된다.
3. **`secureBackupStore.js`도 스텁**이다. 여권번호 등 고유식별정보의 암호화 백업이 필요하면
   실제 DB 연동을 구현할 것.
4. **`clovaOcr.js`의 `FIELD_NAME_MAP`**은 실제 Clova OCR 콘솔에서 발급받은 여권 템플릿의
   응답 필드명에 맞춰 조정해야 한다.
5. **발급일 앵커 폴백(`passportDateExtract.js`)**은 Clova 응답의 `images[0].fields[]`가
   `boundingPoly.vertices` 좌표를 포함한다는 가정하에 동작한다. 실제 응답에 좌표가 없거나
   구조가 다르면 `findIssueDateNearLabel()`의 필드 접근 방식을 그에 맞게 조정할 것.
6. **Notion 데이터베이스 접근 권한**을 내부 담당자로 제한하고, 여권번호 컬럼이 포함된 뷰를
   외부 공유 링크로 노출하지 않도록 워크스페이스 설정을 점검할 것.
7. **CORS**: `ALLOWED_ORIGINS`에 실제 프론트엔드 배포 도메인만 등록할 것.
