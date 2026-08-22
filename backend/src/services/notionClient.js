import { env } from '../config/env.js';

const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

function rt(text) {
  return { rich_text: [{ text: { content: text ? String(text) : '' } }] };
}

function title(text) {
  return { title: [{ text: { content: text ? String(text) : '(이름 미확인)' } }] };
}

function select(name) {
  return name ? { select: { name: String(name) } } : { select: null };
}

function dateProp(iso) {
  return iso ? { date: { start: iso } } : { date: null };
}

function num(n) {
  return { number: n === undefined || n === null || n === '' ? null : Number(n) };
}

/**
 * 확정된 승선객 1인 레코드를 노션 데이터베이스에 페이지로 생성한다.
 * 여권 원본 이미지는 절대 첨부하지 않는다 — storageKey(참조값)만 기록.
 *
 * @param {object} record
 * 필드는 docs/ARCHITECTURE.md 의 데이터 모델(엑셀 컬럼 기준)과 1:1 대응한다.
 */
export async function createPassportRecord(record) {
  const properties = {
    '한글명': title(record.koreanName),
    '행사명': rt(record.eventName),
    '영문성': rt(record.surname),
    '영문이름': rt(record.givenNames),
    '성별': select(record.sex),
    '생년월일': dateProp(record.dateOfBirth),
    '국적': rt(record.nationality),
    '여권번호': rt(record.passportNumber),
    '발급일': dateProp(record.dateOfIssue),
    '만료일': dateProp(record.dateOfExpiry),
    '대표예약자': rt(record.leadName),
    '대표연락처': { phone_number: record.leadPhone || null },
    '루밍그룹': num(record.roomingGroup),
    '예약캐빈': rt(record.cabinType),
    '소속1(여행사)': rt(record.agencyName),
    '소속2(그룹명)': rt(record.groupName),
    '명단매칭상태': select(record.matchStatus),
    '건강특이사항': rt(record.medicalNotes),
    '여권원본참조키': rt(record.imageStorageKey),
    '동의시각': dateProp(record.consentAt),
    '제출일시': dateProp(record.submittedAt),
  };

  const res = await fetch(`${NOTION_API_BASE}/pages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.notion.apiKey()}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      parent: { database_id: env.notion.databaseId() },
      properties,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Notion 페이지 생성 실패 (${res.status}): ${text.slice(0, 500)}`);
  }

  const json = await res.json();
  return { pageId: json.id, url: json.url };
}
