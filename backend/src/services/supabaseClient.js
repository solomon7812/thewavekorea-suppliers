import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

/**
 * 서버 전용 Supabase 클라이언트 (service role 키 사용).
 * 이 키는 RLS를 우회하므로 절대 프론트엔드/어드민 웹앱에 노출하지 않는다.
 * 어드민 웹앱은 별도로 anon key + 직원 로그인(Supabase Auth)을 통해 RLS 하에서만 접근한다.
 */
let client;
export function getSupabase() {
  if (!client) {
    client = createClient(env.supabase.url(), env.supabase.serviceRoleKey(), {
      auth: { persistSession: false },
    });
  }
  return client;
}
