import 'server-only';
import { cookies } from 'next/headers';
import { sql } from './db';
import { env } from './env';
import { ApiError } from './http';
import { randomToken, tokenHash } from './crypto';

export const P_COOKIE = 'mcl_p';
export const A_COOKIE = 'mcl_admin';

export interface EventRow {
  id: string; title: string; venue: string; starts_at: string; ends_at: string; status: string; is_test: boolean;
  max_picks: number; round_first: string; round_middle: string; round_final: string; results_reveal_at: string | null;
  letters_enabled: boolean; letter_limit: number; require_id_check: boolean; retention_days: number;
  closed_at: string | null; purge_after: string | null; stats_snapshot: unknown; version: string; created_at: string;
}
export interface ParticipantRow {
  id: string; event_id: string; nickname: string; kind: string; status: string; gender: string | null;
  birth_year: number | null; pref_gender: string | null; pref_age_min: number | null; pref_age_max: number | null;
  mbti: string | null; purpose: string | null; intro: string | null; answers: Record<string, number> | null;
  type_code: string | null; quiz_done_at: string | null; id_checked: boolean; last_seen_at: string; created_at: string;
}

// ── 참가자 ──
export async function setParticipantCookie(token: string) {
  (await cookies()).set(P_COOKIE, token, {
    httpOnly: true, secure: env.secureCookies, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
}
export async function clearParticipantCookie() {
  (await cookies()).delete(P_COOKIE);
}

export async function currentParticipant(): Promise<{ p: ParticipantRow; ev: EventRow } | null> {
  const token = (await cookies()).get(P_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await sql`
    select row_to_json(p.*) as p, row_to_json(e.*) as ev
    from participants p join events e on e.id = p.event_id
    where p.token_hash = ${tokenHash(token)} and p.status <> 'withdrawn'`;
  if (!rows[0]) return null;
  const p = rows[0].p as ParticipantRow;
  const ev = rows[0].ev as EventRow;
  return { p, ev };
}

export async function requireParticipant() {
  const r = await currentParticipant();
  if (!r) throw new ApiError(401, '참가 정보가 없습니다. 입장 코드로 다시 참여하거나 복구 코드를 사용해 주세요.', 'no_session');
  if (r.p.status === 'banned') throw new ApiError(403, '운영 정책에 따라 참여가 제한되었습니다. 사회자에게 문의해 주세요.', 'banned');
  return r;
}

// ── 관리자 ──
export interface AdminRow { id: string; username: string; role: string }

export async function createAdminSession(adminId: string) {
  const token = randomToken();
  await sql`insert into admin_sessions (token_hash, admin_id, expires_at)
    values (${tokenHash(token)}, ${adminId}, now() + interval '12 hours')`;
  (await cookies()).set(A_COOKIE, token, {
    httpOnly: true, secure: env.secureCookies, sameSite: 'strict', path: '/', maxAge: 60 * 60 * 12,
  });
}

export async function currentAdmin(): Promise<AdminRow | null> {
  const token = (await cookies()).get(A_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await sql<AdminRow[]>`
    select a.id, a.username, a.role from admin_sessions s join admins a on a.id = s.admin_id
    where s.token_hash = ${tokenHash(token)} and s.expires_at > now()`;
  return rows[0] ?? null;
}

export async function requireAdmin() {
  const a = await currentAdmin();
  if (!a) throw new ApiError(401, '관리자 로그인이 필요합니다.', 'admin_required');
  return a;
}

export async function destroyAdminSession() {
  const store = await cookies();
  const token = store.get(A_COOKIE)?.value;
  if (token) await sql`delete from admin_sessions where token_hash = ${tokenHash(token)}`;
  store.delete(A_COOKIE);
}

export async function audit(adminId: string, eventId: string | null, action: string, detail?: unknown) {
  await sql`insert into audit_log (admin_id, event_id, action, detail) values (${adminId}, ${eventId}, ${action}, ${detail ? sql.json(detail as never) : null})`;
}
