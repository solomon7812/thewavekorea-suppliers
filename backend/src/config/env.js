import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith('changeme')) {
    if (process.env.NODE_ENV === 'test') return value ?? '';
    throw new Error(`환경변수 ${name} 가 설정되지 않았습니다. .env를 확인하세요.`);
  }
  return value;
}

function optional(name, fallback) {
  return process.env[name] ?? fallback;
}

export const env = {
  port: Number(optional('PORT', 8080)),
  nodeEnv: optional('NODE_ENV', 'development'),
  allowedOrigins: optional('ALLOWED_ORIGINS', '').split(',').map((s) => s.trim()).filter(Boolean),

  clova: {
    invokeUrl: () => required('CLOVA_OCR_INVOKE_URL'),
    secretKey: () => required('CLOVA_OCR_SECRET_KEY'),
  },

  encryption: {
    keyBase64: () => required('FIELD_ENCRYPTION_KEY_BASE64'),
  },

  storage: {
    endpoint: () => required('OBJECT_STORAGE_ENDPOINT'),
    region: optional('OBJECT_STORAGE_REGION', 'kr-standard'),
    bucket: () => required('OBJECT_STORAGE_BUCKET'),
    accessKey: () => required('OBJECT_STORAGE_ACCESS_KEY'),
    secretKey: () => required('OBJECT_STORAGE_SECRET_KEY'),
    ttlDays: Number(optional('OBJECT_STORAGE_TTL_DAYS', 90)),
  },

  notion: {
    apiKey: () => required('NOTION_API_KEY'),
    databaseId: () => required('NOTION_DATABASE_ID'),
  },

  supabase: {
    url: () => required('SUPABASE_URL'),
    // service_role 키: RLS를 우회하므로 반드시 서버 환경변수로만 보관 (프론트/어드민에 노출 금지)
    serviceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  },

  bookingToken: {
    ttlDays: Number(optional('BOOKING_TOKEN_TTL_DAYS', 14)),
  },

  frontendBaseUrl: optional('FRONTEND_BASE_URL', 'https://suppliers.thewavekorea.com/passport-capture/'),
};
