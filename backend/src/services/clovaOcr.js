import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { parseTD3 } from './mrzParser.js';
import { resolveDateOfIssue, extractDateFromText } from './passportDateExtract.js';

/**
 * Naver Clova OCR (여권/Passport 템플릿) 클라이언트.
 *
 * 주의: Clova OCR 콘솔에서 발급받은 실제 응답 스키마(필드명)에 맞춰
 * `mapClovaFieldsToPassport()` 의 필드명 매핑을 조정해야 한다. 아래는
 * Clova OCR 문서 템플릿 공통 규격(images[0].fields[])을 기준으로 작성했다.
 */

const FIELD_NAME_MAP = {
  surname: ['surname', 'last_name', '성'],
  givenNames: ['given_names', 'first_name', '이름'],
  passportNumber: ['passport_no', 'passport_number', '여권번호'],
  nationality: ['nationality', '국적'],
  dateOfBirth: ['date_of_birth', 'birth_date', '생년월일'],
  sex: ['sex', 'gender', '성별'],
  dateOfIssue: ['date_of_issue', 'issue_date', '발급일'],
  dateOfExpiry: ['date_of_expiry', 'expiry_date', '만료일'],
  issuingCountry: ['issuing_country', 'country_code', '발급국'],
  mrzLine1: ['mrz_line1', 'mrz1'],
  mrzLine2: ['mrz_line2', 'mrz2'],
};

function findField(fields, keys) {
  const lowered = keys.map((k) => k.toLowerCase());
  const hit = fields.find((f) => lowered.includes(String(f.name).toLowerCase()));
  return hit ? hit.inferText?.trim() : null;
}

function mapClovaFieldsToPassport(fields) {
  const result = {};
  for (const [outKey, aliases] of Object.entries(FIELD_NAME_MAP)) {
    result[outKey] = findField(fields, aliases);
  }
  return result;
}

/**
 * @param {Buffer} imageBuffer 여권 사진 (JPEG/PNG)
 * @param {'jpg'|'png'} format
 */
export async function recognizePassport(imageBuffer, format = 'jpg') {
  const requestId = crypto.randomUUID();
  const body = {
    version: 'V2',
    requestId,
    timestamp: Date.now(),
    images: [
      {
        format,
        name: 'passport',
        data: imageBuffer.toString('base64'),
      },
    ],
  };

  const res = await fetch(env.clova.invokeUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OCR-SECRET': env.clova.secretKey(),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Clova OCR 호출 실패 (${res.status}): ${text.slice(0, 500)}`);
  }

  const json = await res.json();
  const image = json.images?.[0];
  if (!image || image.inferResult !== 'SUCCESS') {
    throw new Error(`Clova OCR 인식 실패: ${image?.message || '알 수 없는 오류'}`);
  }

  const fields = image.fields || [];
  const ocrFields = mapClovaFieldsToPassport(fields);

  let mrz = null;
  if (ocrFields.mrzLine1 && ocrFields.mrzLine2) {
    try {
      mrz = parseTD3(ocrFields.mrzLine1, ocrFields.mrzLine2);
    } catch {
      mrz = null;
    }
  }

  // 발급일은 MRZ에 없고 OCR 벤더/여권 서식마다 신뢰도가 크게 갈리는 필드라
  // "명명된 필드 → 라벨 앵커 폴백" 2단계로 별도 보강 추출한다.
  const issueDateResolved = resolveDateOfIssue({
    namedFieldValue: ocrFields.dateOfIssue,
    flatFields: fields,
  });
  ocrFields.dateOfIssue = issueDateResolved.value;

  // 만료일도 같은 정규화 로직을 적용해 인쇄 포맷 편차를 흡수한다 (MRZ 값이 우선순위는 더 높음).
  if (ocrFields.dateOfExpiry) {
    ocrFields.dateOfExpiry = extractDateFromText(ocrFields.dateOfExpiry) || ocrFields.dateOfExpiry;
  }

  return {
    requestId,
    ocrFields,
    mrz,
    fieldConfidence: { dateOfIssue: issueDateResolved.source },
    raw: json,
  };
}
