import { getSupabase } from '../services/supabaseClient.js';

/**
 * 어드민 웹앱에서 오는 요청만 통과시킨다. 어드민 웹앱은 Supabase Auth로 로그인한 뒤
 * access_token을 Authorization: Bearer 헤더로 실어 보낸다. 이 미들웨어는 그 토큰이
 * 실제 유효한 Supabase 세션인지 서버가 직접 검증한다 (클라이언트가 보낸 값을 신뢰하지 않음).
 */
export async function requireStaffAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: '로그인이 필요합니다.' });
  }

  const { data, error } = await getSupabase().auth.getUser(token);
  if (error || !data?.user) {
    return res.status(401).json({ error: '로그인이 만료되었습니다. 다시 로그인해 주세요.' });
  }

  req.staffUser = data.user;
  next();
}
