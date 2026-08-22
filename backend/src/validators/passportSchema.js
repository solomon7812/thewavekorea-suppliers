import { z } from 'zod';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식은 YYYY-MM-DD 이어야 합니다.');

export const passportConfirmSchema = z.object({
  koreanName: z.string().min(1).max(50).optional(),
  surname: z.string().min(1).max(50),
  givenNames: z.string().min(1).max(50),
  sex: z.enum(['M', 'F']),
  dateOfBirth: dateStr,
  nationality: z.string().min(2).max(3),
  passportNumber: z.string().regex(/^[A-Z0-9]{6,9}$/, '여권번호 형식이 올바르지 않습니다.'),
  dateOfIssue: dateStr,
  dateOfExpiry: dateStr,
});

/**
 * 승객 1인 제출 스키마. 전화번호/일행·루밍/캐빈 정보는 더 이상 여기서 받지 않는다 —
 * 예약 생성 시 직원이 이미 입력한 booking/booking_roster 값을 그대로 쓴다.
 * rosterId가 null이면 "사전 명단에 없는 인원"으로 취급되어 match_status='extra'로 기록된다.
 */
export const submitPassportSchema = z.object({
  token: z.string().min(10),
  imageStorageKey: z.string().min(1),
  passport: passportConfirmSchema,
  rosterId: z.string().uuid().nullable(),
  medicalNotes: z.string().max(200).optional(),
  consent: z.object({
    agreed: z.literal(true),
    agreedAt: z.string().datetime(),
    policyVersion: z.string().min(1),
  }),
});
