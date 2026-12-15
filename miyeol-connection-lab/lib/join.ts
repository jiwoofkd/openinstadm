import 'server-only';
import { sql } from './db';
import { ApiError } from './http';

export const NICK_RE = /^[가-힣a-zA-Z0-9_]{2,10}$/;
const RESERVED = ['관리자', '사회자', '운영자', '미열', 'admin', 'host', 'miyeol', '철회한참가자'];
export function checkNickname(n: string) {
  if (!NICK_RE.test(n)) throw new ApiError(400, '닉네임은 한글/영문/숫자/_ 2~10자로 입력해 주세요.');
  if (RESERVED.some((r) => n.toLowerCase().includes(r))) throw new ApiError(400, '사용할 수 없는 닉네임입니다.');
}

export interface CodeInfo { code_id: string; event_id: string; kind: string; title: string; venue: string; status: string; usable: boolean; reason: string | null }

/** 코드 상태 확인 (잠금 없이) */
export async function lookupCode(code: string): Promise<CodeInfo | null> {
  const rows = await sql<CodeInfo[]>`
    select c.id as code_id, c.event_id, c.kind, e.title, e.venue, e.status,
      (c.revoked_at is null and c.expires_at > now() and (c.max_uses is null or c.use_count < c.max_uses) and e.status = 'open') as usable,
      case
        when e.status = 'draft' then '아직 시작 전인 회차입니다.'
        when e.status in ('closed','purged') then '이미 종료된 회차입니다.'
        when c.revoked_at is not null then '사용이 중지된 코드입니다. 매장에 안내된 새 코드를 확인해 주세요.'
        when c.expires_at <= now() then '만료된 코드입니다. 매장에 안내된 새 코드를 확인해 주세요.'
        when c.max_uses is not null and c.use_count >= c.max_uses then '이미 사용된 코드입니다.'
        else null end as reason
    from entry_codes c join events e on e.id = c.event_id where c.code = ${code}`;
  return rows[0] ?? null;
}
