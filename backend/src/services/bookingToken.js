import crypto from 'node:crypto';
import { getSupabase } from './supabaseClient.js';
import { env } from '../config/env.js';

/**
 * 예약(레이블) 단위 1회성 업로드 링크.
 *
 * 이전 버전(uploadToken.js)은 예약자 정보를 토큰 payload에 통째로 서명해 넣었지만,
 * 이제는 실제 DB(bookings/booking_roster)가 있으므로 토큰은 booking_tokens 테이블을
 * 가리키는 "불투명한 참조"로만 쓴다. 이렇게 하면:
 *   - 직원이 링크 발급 후 명단/캐빈 정보를 수정해도 고객이 보는 화면은 항상 최신 DB 값을 반영
 *   - 토큰 자체에는 개인정보가 전혀 담기지 않음 (탈취되어도 디코딩으로 정보가 새지 않음)
 *   - DB에서 즉시 폐기(만료/취소) 가능
 *
 * 토큰 원문은 저장하지 않고 해시만 저장한다 (DB 유출 시에도 링크 위조 불가).
 */

function generateRawToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/** 직원(어드민 웹앱 또는 관리 스크립트)이 예약 생성 시 호출. 반환된 토큰은 이때만 볼 수 있다. */
export async function issueBookingToken(bookingId, createdByUserId) {
  const rawToken = generateRawToken();
  const expiresAt = new Date(Date.now() + env.bookingToken.ttlDays * 24 * 60 * 60 * 1000);

  const { error } = await getSupabase()
    .from('booking_tokens')
    .insert({
      booking_id: bookingId,
      token_hash: hashToken(rawToken),
      expires_at: expiresAt.toISOString(),
      created_by: createdByUserId ?? null,
    });

  if (error) throw new Error(`업로드 링크 발급 실패: ${error.message}`);
  return rawToken;
}

/**
 * 고객이 링크를 열거나 제출할 때 서버가 검증. 예약/행사/사전 명단을 함께 조회해 반환한다.
 */
export async function resolveBookingToken(rawToken) {
  if (!rawToken) return { valid: false, error: '유효한 접속 링크가 아닙니다.' };

  const { data: tokenRow, error: tokenErr } = await getSupabase()
    .from('booking_tokens')
    .select('id, booking_id, expires_at, used_at')
    .eq('token_hash', hashToken(rawToken))
    .maybeSingle();

  if (tokenErr) throw new Error(`토큰 조회 실패: ${tokenErr.message}`);
  if (!tokenRow) return { valid: false, error: '유효한 접속 링크가 아닙니다.' };
  if (tokenRow.used_at) return { valid: false, error: '이미 제출이 완료된 링크입니다.' };
  if (new Date(tokenRow.expires_at) < new Date()) {
    return { valid: false, error: '링크가 만료되었습니다. 여행사에 재발급을 요청해 주세요.' };
  }

  const { data: booking, error: bookingErr } = await getSupabase()
    .from('bookings')
    .select('id, event_id, agency_name, group_name, lead_name, lead_phone, party_size, cabin_type, rooming_note, status, events(name, ship_name, route, departure_date, return_date)')
    .eq('id', tokenRow.booking_id)
    .maybeSingle();

  if (bookingErr) throw new Error(`예약 조회 실패: ${bookingErr.message}`);
  if (!booking) return { valid: false, error: '연결된 예약 정보를 찾을 수 없습니다.' };

  const { data: roster, error: rosterErr } = await getSupabase()
    .from('booking_roster')
    .select('id, seq, korean_name, rooming_group')
    .eq('booking_id', booking.id)
    .order('seq', { ascending: true });

  if (rosterErr) throw new Error(`명단 조회 실패: ${rosterErr.message}`);

  const { data: submitted, error: submittedErr } = await getSupabase()
    .from('passengers')
    .select('id, roster_id, korean_name, match_status')
    .eq('booking_id', booking.id);

  if (submittedErr) throw new Error(`제출 현황 조회 실패: ${submittedErr.message}`);

  return {
    valid: true,
    tokenId: tokenRow.id,
    booking,
    roster: roster ?? [],
    submitted: submitted ?? [],
  };
}

/** 명단 전원 제출 완료 시 호출해 링크를 잠근다 (재사용 방지). */
export async function markBookingTokenUsed(tokenId) {
  const { error } = await getSupabase()
    .from('booking_tokens')
    .update({ used_at: new Date().toISOString() })
    .eq('id', tokenId);
  if (error) throw new Error(`토큰 사용 처리 실패: ${error.message}`);
}
