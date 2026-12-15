import 'server-only';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 가 설정되지 않았습니다.`);
  return v;
}

export const env = {
  get databaseUrl() { return required('DATABASE_URL'); },
  /** 64자리 hex (32바이트). 토큰 HMAC 및 연락처 AES-256-GCM 암호화 키 */
  get appSecret() {
    const v = required('APP_SECRET');
    if (!/^[0-9a-fA-F]{64}$/.test(v)) throw new Error('APP_SECRET 은 64자리 hex 여야 합니다 (openssl rand -hex 32).');
    return v;
  },
  get supabaseUrl() { return process.env.NEXT_PUBLIC_SUPABASE_URL || ''; },
  get supabaseServiceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ''; },
  get cronSecret() { return process.env.CRON_SECRET || ''; },
  get isProd() { return process.env.NODE_ENV === 'production'; },
  /** 로컬 http 테스트에서만 false. 배포 환경에서는 항상 Secure 쿠키 */
  get secureCookies() { return process.env.INSECURE_COOKIES !== '1' && process.env.NODE_ENV === 'production'; },
};
