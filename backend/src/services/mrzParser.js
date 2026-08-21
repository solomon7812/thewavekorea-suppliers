/**
 * ICAO 9303 TD3(여권) MRZ 파서 및 체크섬 검증.
 * 외부 의존성 없음 — OCR 결과가 정확한지 자체적으로 재검증하는 용도.
 * 주의: 여권 발급일(Date of Issue)은 MRZ에 존재하지 않는다. MRZ는 생년월일/만료일만 담는다.
 */

const WEIGHTS = [7, 3, 1];

function charValue(ch) {
  if (ch === '<') return 0;
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 48;
  if (ch >= 'A' && ch <= 'Z') return ch.charCodeAt(0) - 55; // A=10 ... Z=35
  throw new Error(`MRZ에 허용되지 않는 문자: ${ch}`);
}

export function checkDigit(str) {
  let sum = 0;
  for (let i = 0; i < str.length; i += 1) {
    sum += charValue(str[i]) * WEIGHTS[i % 3];
  }
  return sum % 10;
}

function yymmddToIso(yymmdd, { futureBiasedCentury = false } = {}) {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);

  let century;
  if (futureBiasedCentury) {
    // 만료일: 여권 유효기간은 통상 발급 후 10년 이내이므로 2000년대로 가정
    century = 2000;
  } else {
    // 생년월일: 2000+yy 가 미래가 되면 1900년대로 보정
    const currentYear = new Date().getFullYear();
    century = 2000 + yy > currentYear ? 1900 : 2000;
  }
  const year = century + yy;
  return `${year}-${mm}-${dd}`;
}

/**
 * @param {string} line1 44자
 * @param {string} line2 44자
 */
export function parseTD3(line1Raw, line2Raw) {
  const line1 = (line1Raw || '').toUpperCase().padEnd(44, '<').slice(0, 44);
  const line2 = (line2Raw || '').toUpperCase().padEnd(44, '<').slice(0, 44);

  const documentType = line1.slice(0, 1);
  const issuingCountry = line1.slice(2, 5).replace(/</g, '');
  const nameField = line1.slice(5, 44);
  const [surnameRaw, givenRaw = ''] = nameField.split('<<');
  const surname = surnameRaw.replace(/</g, ' ').trim();
  const givenNames = givenRaw.replace(/</g, ' ').trim();

  const passportNumberRaw = line2.slice(0, 9);
  const passportNumberCheck = line2.slice(9, 10);
  const nationality = line2.slice(10, 13).replace(/</g, '');
  const dobRaw = line2.slice(13, 19);
  const dobCheck = line2.slice(19, 20);
  const sex = line2.slice(20, 21).replace('<', 'X');
  const expiryRaw = line2.slice(21, 27);
  const expiryCheck = line2.slice(27, 28);
  const personalNumberRaw = line2.slice(28, 42);
  const personalNumberCheck = line2.slice(42, 43);
  const compositeCheck = line2.slice(43, 44);

  const passportNumber = passportNumberRaw.replace(/</g, '');

  const passportNumberValid = String(checkDigit(passportNumberRaw)) === passportNumberCheck;
  const dobValid = String(checkDigit(dobRaw)) === dobCheck;
  const expiryValid = String(checkDigit(expiryRaw)) === expiryCheck;
  const personalNumberValid = personalNumberRaw.replace(/</g, '') === ''
    ? personalNumberCheck === '0'
    : String(checkDigit(personalNumberRaw)) === personalNumberCheck;

  const compositeInput =
    passportNumberRaw + passportNumberCheck +
    dobRaw + dobCheck +
    expiryRaw + expiryCheck +
    personalNumberRaw + personalNumberCheck;
  const compositeValid = String(checkDigit(compositeInput)) === compositeCheck;

  return {
    documentType,
    issuingCountry,
    surname,
    givenNames,
    passportNumber,
    nationality,
    sex,
    dateOfBirth: yymmddToIso(dobRaw),
    dateOfExpiry: yymmddToIso(expiryRaw, { futureBiasedCentury: true }),
    checks: {
      passportNumberValid,
      dobValid,
      expiryValid,
      personalNumberValid,
      compositeValid,
      allValid: passportNumberValid && dobValid && expiryValid && compositeValid,
    },
  };
}

/**
 * 발급일은 MRZ에 없으므로 OCR로 읽은 값의 "논리적 타당성"만 검증한다.
 */
export function validateIssueDate(issueDateIso, expiryDateIso) {
  const errors = [];
  const issue = issueDateIso ? new Date(issueDateIso) : null;
  const expiry = expiryDateIso ? new Date(expiryDateIso) : null;
  const today = new Date();

  if (!issue || Number.isNaN(issue.getTime())) {
    errors.push('발급일을 인식하지 못했습니다. 직접 입력해 주세요.');
    return { valid: false, errors };
  }
  if (issue > today) {
    errors.push('발급일이 미래 날짜입니다.');
  }
  if (expiry && issue >= expiry) {
    errors.push('발급일이 만료일보다 늦거나 같습니다.');
  }
  if (expiry) {
    const maxValidityMs = 10 * 365.25 * 24 * 60 * 60 * 1000 + 30 * 24 * 60 * 60 * 1000; // 10년 + 여유
    if (expiry.getTime() - issue.getTime() > maxValidityMs) {
      errors.push('발급일-만료일 간격이 10년을 초과합니다. 다시 확인해 주세요.');
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * 출항일 기준 여권 잔여 유효기간 6개월 이상 확인 (크루즈 승선 요건)
 */
export function validateExpiryAgainstSailingDate(expiryDateIso, sailingDateIso, minMonths = 6) {
  if (!expiryDateIso || !sailingDateIso) return { valid: true, errors: [] };
  const expiry = new Date(expiryDateIso);
  const sailing = new Date(sailingDateIso);
  const required = new Date(sailing);
  required.setMonth(required.getMonth() + minMonths);
  if (expiry < required) {
    return {
      valid: false,
      errors: [`여권 유효기간이 출항일 기준 ${minMonths}개월 미만입니다. 만료일: ${expiryDateIso}`],
    };
  }
  return { valid: true, errors: [] };
}
