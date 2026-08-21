import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { encryptBuffer, decryptBuffer } from './encryption.js';

let client;
function getClient() {
  if (!client) {
    client = new S3Client({
      endpoint: env.storage.endpoint(),
      region: env.storage.region,
      credentials: {
        accessKeyId: env.storage.accessKey(),
        secretAccessKey: env.storage.secretKey(),
      },
      forcePathStyle: true, // NCP Object Storage / S3 호환 스토리지 대응
    });
  }
  return client;
}

/**
 * 여권 원본 이미지를 AES-256-GCM으로 암호화한 뒤 오브젝트 스토리지에 저장한다.
 * 버킷의 라이프사이클 규칙(OBJECT_STORAGE_TTL_DAYS)이 자동 만료 삭제를 수행하므로,
 * 애플리케이션 레벨에서는 만료 메타데이터만 함께 기록한다.
 * @returns {Promise<string>} storageKey — 자체 DB에 저장할 참조 키 (Notion에는 저장하지 않음)
 */
export async function storeEncryptedPassportImage(imageBuffer, { requestId }) {
  const key = `passport-images/${new Date().toISOString().slice(0, 10)}/${requestId}-${crypto.randomBytes(4).toString('hex')}.enc`;
  const encrypted = encryptBuffer(imageBuffer);
  const expiresAt = new Date(Date.now() + env.storage.ttlDays * 24 * 60 * 60 * 1000);

  await getClient().send(
    new PutObjectCommand({
      Bucket: env.storage.bucket(),
      Key: key,
      Body: encrypted,
      ContentType: 'application/octet-stream',
      Metadata: {
        'expires-at': expiresAt.toISOString(),
        'request-id': requestId,
      },
      ServerSideEncryption: 'AES256',
    }),
  );

  return key;
}

/** 관리자 재확인 용도로만 사용. 접근 시 별도 인가·감사로그가 반드시 선행되어야 한다. */
export async function retrieveDecryptedPassportImage(storageKey) {
  const res = await getClient().send(
    new GetObjectCommand({ Bucket: env.storage.bucket(), Key: storageKey }),
  );
  const chunks = [];
  for await (const chunk of res.Body) chunks.push(chunk);
  return decryptBuffer(Buffer.concat(chunks));
}
