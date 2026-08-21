/**
 * 여권 발급일(Date of Issue) 전용 보강 추출 로직.
 *
 * 발급일은 ICAO MRZ에 존재하지 않아 오직 여권 상단 인쇄영역(VIZ) 텍스트에서만 읽을 수 있고,
 * 국가/버전별로 인쇄 서식이 제각각이라 OCR 신뢰도가 가장 낮은 필드다. 그래서 이 필드만은
 * 1) OCR 벤더가 반환한 "명명된 필드(named field)"를 우선 신뢰하고,
 * 2) 값이 없거나 날짜로 해석되지 않으면 "발급일/Date of issue" 라벨 토큰 주변에서
 *    직접 날짜 패턴을 찾는 앵커 기반 폴백을 수행한다.
 * 두 경로 모두 실패하면 프론트엔드가 사용자에게 직접 입력을 요구하도록 null을 반환한다.
 */

const MONTH_ABBR = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const pad = (n) => String(n).padStart(2, '0');

function isValidYmd(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 텍스트 한 조각에서 날짜를 찾는다. 한국 여권 인쇄 포맷("15 8월/AUG 2020")을 최우선으로 지원.
const DATE_EXTRACTORS = [
  // 한국 여권: DD M월/MON YYYY (예: 15 8월/AUG 2020, 05 5월/MAY 1970)
  (text) => {
    const m = text.match(/(\d{1,2})\s*(\d{1,2})\s*월\s*\/?\s*([A-Za-z]{3})\.?\s*(\d{4})/);
    if (!m) return null;
    const [, d, mo] = m;
    const year = Number(m[4]);
    const day = Number(d);
    const month = Number(mo);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
  },
  // DD MON YYYY / DD-MON-YYYY / DD/MON/YYYY (예: 15 AUG 2020, 15-AUG-2020)
  (text) => {
    const m = text.match(/(\d{1,2})[\s\-/]([A-Za-z]{3})\.?[\s\-/](\d{4})/);
    if (!m) return null;
    const month = MONTH_ABBR[m[2].toUpperCase()];
    if (!month) return null;
    const day = Number(m[1]);
    const year = Number(m[3]);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
  },
  // YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
  (text) => {
    const m = text.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
  },
  // YYYY.MM.DD 형태가 아닌 순수 8자리(YYYYMMDD)
  (text) => {
    const m = text.match(/\b(\d{4})(\d{2})(\d{2})\b/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad(month)}-${pad(day)}`;
  },
];

export function extractDateFromText(text) {
  if (!text) return null;
  for (const extract of DATE_EXTRACTORS) {
    const iso = extract(text);
    if (iso) return iso;
  }
  return null;
}

const ISSUE_LABEL_RE = /(발급일|발행일|Date\s*of\s*[Ii]ssue|ISSUE)/;

function centerOf(boundingPoly) {
  const vertices = boundingPoly?.vertices || [];
  if (!vertices.length) return null;
  const xs = vertices.map((v) => v.x ?? 0);
  const ys = vertices.map((v) => v.y ?? 0);
  return {
    x: xs.reduce((a, b) => a + b, 0) / xs.length,
    y: ys.reduce((a, b) => a + b, 0) / ys.length,
    height: Math.max(...ys) - Math.min(...ys),
  };
}

/**
 * OCR이 반환한 평면 텍스트 토큰 목록(Clova General/Document OCR의 images[0].fields 형태:
 * [{inferText, boundingPoly:{vertices:[{x,y}...]}}]) 에서 "발급일" 라벨 주변의 날짜를 찾는다.
 * 라벨 필드 자체에 값이 붙어 있는 경우, 그리고 같은 줄에서 라벨 오른쪽에 별도 토큰으로
 * 떨어져 있는 경우 모두 처리한다.
 */
export function findIssueDateNearLabel(fields) {
  if (!Array.isArray(fields) || fields.length === 0) return null;

  const labelField = fields.find((f) => ISSUE_LABEL_RE.test(f.inferText || ''));
  if (!labelField) return null;

  const inline = extractDateFromText(labelField.inferText);
  if (inline) return inline;

  const labelCenter = centerOf(labelField.boundingPoly);
  if (!labelCenter) return null;
  const lineTolerance = Math.max(labelCenter.height || 0, 12);

  const sameLineCandidates = fields
    .filter((f) => f !== labelField)
    .map((f) => ({ f, center: centerOf(f.boundingPoly) }))
    .filter(({ center }) => center && Math.abs(center.y - labelCenter.y) <= lineTolerance)
    .sort((a, b) => a.center.x - b.center.x);

  // OCR은 "15" "8월/AUG" "2020" 처럼 날짜를 여러 토큰으로 쪼개는 경우가 흔하다.
  // 우선 같은 줄의 토큰들을 x좌표 순으로 이어붙여 통째로 매칭을 시도하고,
  // 실패하면 토큰 단위로도 한 번 더 시도한다.
  const joinedLineText = sameLineCandidates.map(({ f }) => f.inferText).join(' ');
  const fromJoinedLine = extractDateFromText(joinedLineText);
  if (fromJoinedLine) return fromJoinedLine;

  for (const { f } of sameLineCandidates) {
    const iso = extractDateFromText(f.inferText);
    if (iso) return iso;
  }

  return null;
}

/**
 * 발급일 최종 결정: 명명된 필드 → 라벨 앵커 폴백 순으로 시도하고, 어느 경로로 얻었는지
 * source로 함께 반환한다. 프론트엔드는 source가 'template'이 아니면 해당 필드를
 * 시각적으로 강조해 사용자가 반드시 실물 여권과 대조하도록 유도해야 한다.
 */
export function resolveDateOfIssue({ namedFieldValue, flatFields }) {
  const fromNamedField = extractDateFromText(namedFieldValue);
  if (fromNamedField) {
    return { value: fromNamedField, source: 'template' };
  }
  const fromAnchor = findIssueDateNearLabel(flatFields);
  if (fromAnchor) {
    return { value: fromAnchor, source: 'anchor-fallback' };
  }
  return { value: null, source: 'not-found' };
}
