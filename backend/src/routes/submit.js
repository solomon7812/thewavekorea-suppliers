import { Router } from 'express';
import { submitPassportSchema } from '../validators/passportSchema.js';
import { validateIssueDate } from '../services/mrzParser.js';
import { createPassportRecord } from '../services/notionClient.js';
import { encryptField } from '../services/encryption.js';
import { saveEncryptedBackupRecord } from '../services/secureBackupStore.js';
import { verifyUploadToken } from '../services/uploadToken.js';
import { isTokenUsed, markTokenUsed } from '../services/usedTokenStore.js';
import { auditLog } from '../services/auditLog.js';

export const submitRouter = Router();

submitRouter.post('/api/passport/submit', async (req, res, next) => {
  try {
    const parsed = submitPassportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: '입력값을 확인해 주세요.', details: parsed.error.flatten() });
    }
    const { uploadToken, imageStorageKey, passport, contact, consent } = parsed.data;

    const tokenCheck = verifyUploadToken(uploadToken);
    if (!tokenCheck.valid) {
      return res.status(401).json({ error: tokenCheck.error });
    }
    if (isTokenUsed(tokenCheck.payload.jti)) {
      return res.status(409).json({ error: '이미 제출이 완료된 링크입니다.' });
    }

    const issueDateCheck = validateIssueDate(passport.dateOfIssue, passport.dateOfExpiry);
    if (!issueDateCheck.valid) {
      return res.status(400).json({ error: '여권 날짜 정보를 다시 확인해 주세요.', details: issueDateCheck.errors });
    }

    const requestId = tokenCheck.payload.jti;

    // 감사/재확인용 암호화 백업 (정본). 실패해도 고객 제출 자체는 막지 않되 반드시 로그로 남긴다.
    try {
      await saveEncryptedBackupRecord({
        requestId,
        passportNumberEncrypted: encryptField(passport.passportNumber),
        dateOfBirthEncrypted: encryptField(passport.dateOfBirth),
      });
    } catch (backupErr) {
      auditLog('secure_backup_failed', { requestId, message: backupErr.message });
    }

    const notionResult = await createPassportRecord({
      koreanName: passport.koreanName,
      surname: passport.surname,
      givenNames: passport.givenNames,
      sex: passport.sex,
      dateOfBirth: passport.dateOfBirth,
      nationality: passport.nationality,
      passportNumber: passport.passportNumber,
      dateOfIssue: passport.dateOfIssue,
      dateOfExpiry: passport.dateOfExpiry,
      phone: contact.phone,
      groupNo: contact.groupNo ?? tokenCheck.payload.groupNo,
      roomingGroup: contact.roomingGroup,
      cabinType: contact.cabinType,
      maxOccupancy: contact.maxOccupancy,
      agencyName: tokenCheck.payload.agencyName,
      groupName: tokenCheck.payload.groupName,
      medicalNotes: contact.medicalNotes,
      imageStorageKey,
      consentAt: consent.agreedAt,
      submittedAt: new Date().toISOString(),
    });

    markTokenUsed(tokenCheck.payload.jti);

    auditLog('passport_submit_success', {
      requestId,
      agencyName: tokenCheck.payload.agencyName,
      passportNumber: passport.passportNumber,
      phone: contact.phone,
      notionPageId: notionResult.pageId,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
