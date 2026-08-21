import { Router } from 'express';
import multer from 'multer';
import { recognizePassport } from '../services/clovaOcr.js';
import { validateIssueDate } from '../services/mrzParser.js';
import { storeEncryptedPassportImage } from '../services/objectStorage.js';
import { verifyUploadToken } from '../services/uploadToken.js';
import { isTokenUsed } from '../services/usedTokenStore.js';
import { auditLog } from '../services/auditLog.js';

const upload = multer({
  storage: multer.memoryStorage(), // 디스크에 절대 기록하지 않음
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/heic', 'image/heif'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('JPEG/PNG/HEIC 이미지만 업로드할 수 있습니다.'));
    }
    cb(null, true);
  },
});

export const ocrRouter = Router();

ocrRouter.post('/api/passport/ocr', upload.single('passportImage'), async (req, res, next) => {
  try {
    const { uploadToken } = req.body;
    const tokenCheck = verifyUploadToken(uploadToken);
    if (!tokenCheck.valid) {
      return res.status(401).json({ error: tokenCheck.error });
    }
    if (isTokenUsed(tokenCheck.payload.jti)) {
      return res.status(409).json({ error: '이미 제출이 완료된 링크입니다.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: '여권 이미지가 필요합니다.' });
    }

    const format = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
    const ocrResult = await recognizePassport(req.file.buffer, format);

    const dateOfIssue = ocrResult.ocrFields.dateOfIssue || null;
    const dateOfExpiry = ocrResult.mrz?.dateOfExpiry || ocrResult.ocrFields.dateOfExpiry || null;
    const issueDateCheck = validateIssueDate(dateOfIssue, dateOfExpiry);

    const imageStorageKey = await storeEncryptedPassportImage(req.file.buffer, {
      requestId: ocrResult.requestId,
    });

    auditLog('passport_ocr_success', {
      requestId: ocrResult.requestId,
      agencyName: tokenCheck.payload.agencyName,
      mrzChecksumValid: ocrResult.mrz?.checks?.allValid ?? null,
      dateOfIssueSource: ocrResult.fieldConfidence?.dateOfIssue ?? null,
    });

    res.json({
      requestId: ocrResult.requestId,
      imageStorageKey,
      passport: {
        surname: ocrResult.mrz?.surname || ocrResult.ocrFields.surname || '',
        givenNames: ocrResult.mrz?.givenNames || ocrResult.ocrFields.givenNames || '',
        sex: ocrResult.mrz?.sex || ocrResult.ocrFields.sex || '',
        dateOfBirth: ocrResult.mrz?.dateOfBirth || ocrResult.ocrFields.dateOfBirth || '',
        nationality: ocrResult.mrz?.nationality || ocrResult.ocrFields.nationality || '',
        passportNumber: ocrResult.mrz?.passportNumber || ocrResult.ocrFields.passportNumber || '',
        dateOfIssue: dateOfIssue || '',
        dateOfExpiry: dateOfExpiry || '',
      },
      validation: {
        mrzDetected: Boolean(ocrResult.mrz),
        mrzChecksum: ocrResult.mrz?.checks || null,
        issueDate: issueDateCheck,
        // 'template': OCR 벤더가 명명된 필드로 직접 반환 / 'anchor-fallback': 라벨 주변 탐색으로 보강
        // / 'not-found': 인식 실패, 사용자가 반드시 직접 입력해야 함
        dateOfIssueSource: ocrResult.fieldConfidence?.dateOfIssue ?? 'not-found',
      },
      prefill: {
        agencyName: tokenCheck.payload.agencyName,
        groupName: tokenCheck.payload.groupName,
        groupNo: tokenCheck.payload.groupNo,
      },
    });
  } catch (err) {
    next(err);
  }
});
