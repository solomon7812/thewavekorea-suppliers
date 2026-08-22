import { Router } from 'express';
import { resolveBookingToken } from '../services/bookingToken.js';
import { auditLog } from '../services/auditLog.js';

export const bookingRouter = Router();

/**
 * 고객이 링크를 열었을 때 첫 화면("예약자 정보 확인")에 필요한 정보를 반환한다.
 * 여권 등 민감정보는 전혀 포함하지 않는다 — 대표예약자/연락처/인원/한글명단/캐빈 정보뿐.
 */
bookingRouter.get('/api/booking/:token', async (req, res, next) => {
  try {
    const result = await resolveBookingToken(req.params.token);
    if (!result.valid) {
      return res.status(401).json({ error: result.error });
    }

    const submittedByRoster = new Map(result.submitted.map((p) => [p.roster_id, p]));
    const roster = result.roster.map((r) => ({
      id: r.id,
      seq: r.seq,
      koreanName: r.korean_name,
      roomingGroup: r.rooming_group,
      submitted: submittedByRoster.has(r.id),
      matchStatus: submittedByRoster.get(r.id)?.match_status ?? null,
    }));

    const extraSubmitted = result.submitted.filter((p) => !p.roster_id).length;

    auditLog('booking_link_opened', { bookingId: result.booking.id });

    res.json({
      booking: {
        id: result.booking.id,
        eventName: result.booking.events?.name,
        shipName: result.booking.events?.ship_name,
        route: result.booking.events?.route,
        departureDate: result.booking.events?.departure_date,
        returnDate: result.booking.events?.return_date,
        agencyName: result.booking.agency_name,
        groupName: result.booking.group_name,
        leadName: result.booking.lead_name,
        leadPhone: result.booking.lead_phone,
        partySize: result.booking.party_size,
        cabinType: result.booking.cabin_type,
        roomingNote: result.booking.rooming_note,
      },
      roster,
      extraSubmittedCount: extraSubmitted,
      allSubmitted: roster.every((r) => r.submitted) && roster.length > 0,
    });
  } catch (err) {
    next(err);
  }
});
