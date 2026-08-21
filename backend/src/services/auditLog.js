import { maskPassportNumber, maskPhone } from './encryption.js';

/**
 * PII를 절대 원문으로 남기지 않는 구조화 감사 로그.
 * 운영 환경에서는 stdout 대신 중앙 로그 수집기(예: NCP Cloud Log Analytics)로 전송하도록 교체.
 */
export function auditLog(event, fields = {}) {
  const safe = { ...fields };
  if (safe.passportNumber) safe.passportNumber = maskPassportNumber(safe.passportNumber);
  if (safe.phone) safe.phone = maskPhone(safe.phone);
  delete safe.imageBuffer;
  delete safe.rawOcrResponse;

  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      event,
      ...safe,
    }),
  );
}
