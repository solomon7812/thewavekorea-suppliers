import { auditLog } from './auditLog.js';

/**
 * 감사/재확인용 암호화 백업 저장소 인터페이스 (스텁).
 *
 * 노션은 접근 통제가 상대적으로 느슨할 수 있어, 여권번호 등 고유식별정보의
 * "정본"은 별도의 암호화된 자체 DB(Postgres + pgcrypto, DynamoDB 등)에 필드 단위로
 * 암호화(encryptField)하여 보관하는 것을 권장한다. 실제 DB 연동 시 이 파일만 교체하면 된다.
 */
export async function saveEncryptedBackupRecord(encryptedRecord) {
  auditLog('secure_backup_store_stub_called', { requestId: encryptedRecord.requestId });
  // TODO: 실제 운영 DB에 저장하도록 구현 (예: INSERT ... 여권번호_encrypted 컬럼)
  return { stored: false, reason: 'secureBackupStore가 아직 실제 DB에 연결되지 않았습니다.' };
}
