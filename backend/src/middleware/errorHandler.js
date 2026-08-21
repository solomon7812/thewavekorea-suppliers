import { auditLog } from '../services/auditLog.js';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  auditLog('unhandled_error', { status, message: err.message, path: req.path });

  // 스택트레이스/내부 세부정보는 응답에 절대 포함하지 않는다.
  res.status(status).json({
    error: status === 500 ? '서버 오류가 발생했습니다.' : err.publicMessage || err.message,
  });
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Not found' });
}
