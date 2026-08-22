/**
 * "대표 예약자 내 명단 동일한 승객 체크" (업무 순서 5번).
 *
 * 실제 매칭은 고객이 명단 체크리스트에서 자신이 촬영하는 대상(roster 항목)을 직접
 * 선택하는 것으로 1차 확정된다 (rosterId). 이 모듈은 그 선택이 실제 여권 OCR 결과와
 * 일치하는지 최종 검증하는 안전망 역할만 한다 — 예: 명단에서 실수로 다른 사람을 선택했거나,
 * OCR로 읽은 한글 성명이 사전 명단과 다른 경우를 잡아내 직원이 검토하도록 표시한다.
 */

function normalizeName(name) {
  return (name || '').replace(/\s+/g, '').trim();
}

/**
 * @param {string|null} rosterId - 고객이 선택한 사전 명단 항목 ID (없으면 "명단에 없는 인원")
 * @param {string} rosterKoreanName - 선택한 명단 항목의 한글 성명
 * @param {string} submittedKoreanName - OCR/고객이 확인한 한글 성명
 * @returns {'matched'|'unmatched'|'extra'}
 */
export function evaluateMatchStatus({ rosterId, rosterKoreanName, submittedKoreanName }) {
  if (!rosterId) return 'extra';
  if (normalizeName(rosterKoreanName) === normalizeName(submittedKoreanName)) return 'matched';
  return 'unmatched';
}

export { normalizeName };
