import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * 여행사별로 1회성 업로드 링크를 발급하기 위한 서명 토큰.
 * 토큰에는 PII를 넣지 않고(소속/그룹 메타데이터만) 서버가 서명 검증 + 만료 + 1회 사용 여부만 확인한다.
 * "1회 사용" 상태는 이 모듈이 아니라 호출하는 쪽(DB/캐시)에서 submit 성공 시 마킹해야 한다.
 */

function base64url(input) {
  return Buffer.from(input).toString('base64url');
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', env.uploadToken.secret()).update(payloadB64).digest('base64url');
}

export function issueUploadToken({ agencyName, groupName, groupNo, sailingDate }) {
  const payload = {
    agencyName,
    groupName,
    groupNo,
    sailingDate,
    iat: Date.now(),
    exp: Date.now() + env.uploadToken.ttlDays * 24 * 60 * 60 * 1000,
    jti: crypto.randomUUID(),
  };
  const payloadB64 = base64url(JSON.stringify(payload));
  const sig = sign(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifyUploadToken(token) {
  if (!token || !token.includes('.')) {
    return { valid: false, error: '토큰 형식이 올바르지 않습니다.' };
  }
  const [payloadB64, sig] = token.split('.');
  const expectedSig = sign(payloadB64);

  const sigBuf = Buffer.from(sig || '');
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: '유효하지 않은 링크입니다.' };
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: '토큰을 해석할 수 없습니다.' };
  }

  if (Date.now() > payload.exp) {
    return { valid: false, error: '링크가 만료되었습니다. 여행사에 재발급을 요청해 주세요.' };
  }

  return { valid: true, payload };
}
