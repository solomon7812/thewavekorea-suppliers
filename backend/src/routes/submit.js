import { Router } from 'express';
import { submitPassportSchema } from '../validators/passportSchema.js';
import { validateIssueDate } from '../services/mrzParser.js';
import { createPassportRecord } from '../services/notionClient.js';
import { encryptField, maskPassportNumber } from '../services/encryption.js';
import { resolveBookingToken, markBookingTokenUsed } from '../services/bookingToken.js';
import { evaluateMatchStatus } from '../services/passengerMatch.js';
import { getSupabase } from '../services/supabaseClient.js';
import { auditLog } from '../services/auditLog.js';

export const submitRouter = Router();

submitRouter.post('/api/passport/submit', async (req, res, next) => {
  try {
    const parsed = submitPassportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: '입력값을 확인해 주세요.', details: parsed.error.flatten() });
    }
    const { token, imageStorageKey, passport, rosterId, medicalNotes, consent } = parsed.data;

    const tokenCheck = await resolveBookingToken(token);
    if (!tokenCheck.valid) {
      return res.status(401).json({ error: tokenCheck.error });
    }

    const issueDateCheck = validateIssueDate(passport.dateOfIssue, passport.dateOfExpiry);
    if (!issueDateCheck.valid) {
      return res.status(400).json({ error: '여권 날짜 정보를 다시 확인해 주세요.', details: issueDateCheck.errors });
    }

    let rosterEntry = null;
    if (rosterId) {
      rosterEntry = tokenCheck.roster.find((r) => r.id === rosterId) ?? null;
      if (!rosterEntry) {
        return res.status(400).json({ error: '선택한 명단 항목을 찾을 수 없습니다.' });
      }
    }

    const matchStatus = evaluateMatchStatus({
      rosterId,
      rosterKoreanName: rosterEntry?.korean_name,
      submittedKoreanName: passport.koreanName,
    });

    const supabase = getSupabase();
    const passengerRow = {
      booking_id: tokenCheck.booking.id,
      roster_id: rosterId,
      match_status: matchStatus,
      korean_name: passport.koreanName ?? null,
      surname: passport.surname,
      given_names: passport.givenNames,
      sex: passport.sex,
      date_of_birth: passport.dateOfBirth,
      nationality: passport.nationality,
      passport_number_encrypted: encryptField(passport.passportNumber),
      passport_number_masked: maskPassportNumber(passport.passportNumber),
      date_of_issue: passport.dateOfIssue,
      date_of_expiry: passport.dateOfExpiry,
      medical_notes: medicalNotes ?? null,
      image_storage_key: imageStorageKey,
      submitted_at: new Date().toISOString(),
    };

    // roster_id가 있으면 같은 사람 재제출을 업데이트로 처리 (업무 순서 6: 레이블 내 정보 업데이트).
    // roster_id가 없으면("명단에 없는 인원") 항상 새 행으로 추가.
    let upsertError;
    if (rosterId) {
      ({ error: upsertError } = await supabase
        .from('passengers')
        .upsert(passengerRow, { onConflict: 'roster_id' }));
    } else {
      ({ error: upsertError } = await supabase.from('passengers').insert(passengerRow));
    }
    if (upsertError) throw new Error(`승객 정보 저장 실패: ${upsertError.message}`);

    let notionResult = { pageId: null };
    try {
      notionResult = await createPassportRecord({
        eventName: tokenCheck.booking.events?.name,
        koreanName: passport.koreanName,
        surname: passport.surname,
        givenNames: passport.givenNames,
        sex: passport.sex,
        dateOfBirth: passport.dateOfBirth,
        nationality: passport.nationality,
        passportNumber: passport.passportNumber,
        dateOfIssue: passport.dateOfIssue,
        dateOfExpiry: passport.dateOfExpiry,
        leadName: tokenCheck.booking.lead_name,
        leadPhone: tokenCheck.booking.lead_phone,
        cabinType: tokenCheck.booking.cabin_type,
        roomingGroup: rosterEntry?.rooming_group,
        agencyName: tokenCheck.booking.agency_name,
        groupName: tokenCheck.booking.group_name,
        medicalNotes,
        matchStatus,
        imageStorageKey,
        consentAt: consent.agreedAt,
        submittedAt: passengerRow.submitted_at,
      });
    } catch (notionErr) {
      // 노션은 보조 채널(내부 열람용)이므로 실패해도 고객 제출 자체는 막지 않는다.
      auditLog('notion_sync_failed', { bookingId: tokenCheck.booking.id, message: notionErr.message });
    }

    const { count: rosterCount } = await supabase
      .from('booking_roster')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', tokenCheck.booking.id);
    const { count: submittedCount } = await supabase
      .from('passengers')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', tokenCheck.booking.id)
      .not('roster_id', 'is', null);

    const allSubmitted = (rosterCount ?? 0) > 0 && (submittedCount ?? 0) >= (rosterCount ?? 0);
    if (allSubmitted) {
      await markBookingTokenUsed(tokenCheck.tokenId);
    }

    auditLog('passport_submit_success', {
      bookingId: tokenCheck.booking.id,
      passportNumber: passport.passportNumber,
      matchStatus,
      notionPageId: notionResult.pageId,
      allSubmitted,
    });

    res.json({ ok: true, matchStatus, allSubmitted });
  } catch (err) {
    next(err);
  }
});
