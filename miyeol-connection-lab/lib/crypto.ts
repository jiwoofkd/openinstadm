import 'server-only';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv, randomInt } from 'node:crypto';
import { env } from './env';

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

/** 토큰은 서버 비밀키로 HMAC 하여 저장 (DB 유출 시에도 토큰 재사용 불가) */
export function tokenHash(token: string) {
  return createHmac('sha256', Buffer.from(env.appSecret, 'hex')).update(token).digest('hex');
}

export function sha256(s: string) {
  return createHash('sha256').update(s).digest('hex');
}

export function verifyPassword(password: string, stored: string) {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** 혼동되는 글자(0,O,1,I,L) 제외 */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generateCode(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function generateRecoveryCode() {
  return `${generateCode(4)}-${generateCode(4)}`;
}

function key() { return Buffer.from(env.appSecret, 'hex'); }

export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${enc.toString('base64url')}`;
}

export function decrypt(payload: string) {
  const [v, iv, tag, data] = payload.split('.');
  if (v !== 'v1') throw new Error('unsupported');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}
