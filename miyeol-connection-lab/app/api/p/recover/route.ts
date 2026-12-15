import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, clientIp, ApiError } from '@/lib/http';
import { assertNotLimited, recordFailure } from '@/lib/rate-limit';
import { sql } from '@/lib/db';
import { normalizeNickname } from '@/lib/rules';
import { randomToken, tokenHash } from '@/lib/crypto';
import { setParticipantCookie } from '@/lib/auth';

const Body = z.object({ nickname: z.string().trim().max(20), recoveryCode: z.string().trim().toUpperCase().max(12) });

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const ip = clientIp(req);
  await assertNotLimited(`recover:${ip}`, 8, 900);
  const b = await readBody(req, Body);
  const token = randomToken();
  const rows = await sql<{ id: string }[]>`
    update participants p set token_hash = ${tokenHash(token)}, last_seen_at = now()
    from events e
    where e.id = p.event_id and e.status in ('open','closed') and p.status in ('active','left')
      and p.nickname_key = ${normalizeNickname(b.nickname)} and p.recovery_hash = ${tokenHash(b.recoveryCode)}
    returning p.id`;
  if (rows.length !== 1) {
    await recordFailure(`recover:${ip}`);
    throw new ApiError(404, '닉네임 또는 복구 코드가 일치하지 않습니다.');
  }
  await setParticipantCookie(token);
  return json({ ok: true });
});
