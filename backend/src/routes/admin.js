import { Router } from 'express';
import { z } from 'zod';
import { requireStaffAuth } from '../middleware/requireStaffAuth.js';
import { issueBookingToken } from '../services/bookingToken.js';
import { getSupabase } from '../services/supabaseClient.js';
import { auditLog } from '../services/auditLog.js';
import { env } from '../config/env.js';

export const adminRouter = Router();

adminRouter.use('/api/admin', requireStaffAuth);

/**
 * 예약(레이블) 하나에 대해 1회성 여권 업로드 링크를 발급한다.
 * events/bookings/booking_roster 자체의 CRUD는 어드민 웹앱이 Supabase(RLS)로 직접 처리하고,
 * 이 엔드포인트만 백엔드를 거치는 이유: booking_tokens는 서버만 쓸 수 있게 잠가 두었기 때문
 * (토큰 발급 로직과 해시 방식을 한 곳에서만 통제하기 위함).
 */
adminRouter.post('/api/admin/bookings/:bookingId/link', async (req, res, next) => {
  try {
    const { bookingId } = z.object({ bookingId: z.string().uuid() }).parse(req.params);

    const { data: booking, error } = await getSupabase()
      .from('bookings')
      .select('id')
      .eq('id', bookingId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!booking) return res.status(404).json({ error: '예약을 찾을 수 없습니다.' });

    const token = await issueBookingToken(bookingId, req.staffUser.id);
    const url = `${env.frontendBaseUrl}?token=${token}`;

    auditLog('booking_link_issued', { bookingId, staffUserId: req.staffUser.id });

    res.json({ url });
  } catch (err) {
    next(err);
  }
});
