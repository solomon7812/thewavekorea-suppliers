import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getKey() {
  const key = Buffer.from(env.encryption.keyBase64(), 'base64');
  if (key.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY_BASE64 은 base64로 인코딩된 32바이트 키여야 합니다.');
  }
  return key;
}

/**
 * 여권번호 등 고유식별정보 필드 암호화. 반환값은 base64 문자열(iv:authTag:ciphertext 결합)로,
 * DB의 단일 컬럼에 그대로 저장 가능하다.
 */
export function encryptField(plaintext) {
  if (plaintext == null || plaintext === '') return null;
  const key = getKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
}

export function decryptField(payloadBase64) {
  if (!payloadBase64) return null;
  const key = getKey();
  const buf = Buffer.from(payloadBase64, 'base64');
  const iv = buf.subarray(0, IV_LENGTH);
  const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + 16);
  const ciphertext = buf.subarray(IV_LENGTH + 16);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/**
 * 이미지 등 대용량 바이너리 암호화 (오브젝트 스토리지 업로드 전용).
 */
export function encryptBuffer(plainBuffer) {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]);
}

export function decryptBuffer(encryptedBuffer) {
  const key = getKey();
  const iv = encryptedBuffer.subarray(0, IV_LENGTH);
  const authTag = encryptedBuffer.subarray(IV_LENGTH, IV_LENGTH + 16);
  const ciphertext = encryptedBuffer.subarray(IV_LENGTH + 16);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/** 로그/화면 표시용 마스킹: M03391130 -> M0339****0 */
export function maskPassportNumber(passportNumber) {
  if (!passportNumber || passportNumber.length < 4) return '****';
  const visibleStart = passportNumber.slice(0, Math.min(5, passportNumber.length - 1));
  const last = passportNumber.slice(-1);
  return `${visibleStart}${'*'.repeat(Math.max(0, passportNumber.length - visibleStart.length - 1))}${last}`;
}

export function maskPhone(phone) {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
}
