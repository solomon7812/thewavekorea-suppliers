/**
 * 업로드 토큰의 "1회 제출" 여부를 추적한다.
 *
 * 기본 구현은 인메모리이며 프로세스 재시작/다중 인스턴스 환경에서는 동작하지 않는다.
 * 운영 배포 시에는 Redis 등 외부 스토어로 교체할 것 (예: SET jti EX ttlSeconds NX).
 */
const usedTokens = new Set();

export function isTokenUsed(jti) {
  return usedTokens.has(jti);
}

export function markTokenUsed(jti) {
  usedTokens.add(jti);
}
