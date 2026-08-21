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

export const contactAndGroupSchema = z.object({
  phone: z.string().regex(/^01[0-9]-?\d{3,4}-?\d{4}$/, '휴대폰 번호 형식이 올바르지 않습니다.'),
  groupNo: z.coerce.number().int().positive().optional(),
  roomingGroup: z.coerce.number().int().positive().optional(),
  cabinType: z.string().max(20).optional(),
  maxOccupancy: z.coerce.number().int().positive().max(8).optional(),
  medicalNotes: z.string().max(200).optional(),
});

export const submitPassportSchema = z.object({
  uploadToken: z.string().min(10),
  imageStorageKey: z.string().min(1),
  passport: passportConfirmSchema,
  contact: contactAndGroupSchema,
  consent: z.object({
    agreed: z.literal(true),
    agreedAt: z.string().datetime(),
    policyVersion: z.string().min(1),
  }),
});
