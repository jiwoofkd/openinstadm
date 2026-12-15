import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, clientIp, ApiError } from '@/lib/http';
import { assertNotLimited, recordFailure } from '@/lib/rate-limit';
import { checkNickname } from '@/lib/join';
import { sql } from '@/lib/db';
import { isAdult, normalizeNickname } from '@/lib/rules';
import { currentParticipant, setParticipantCookie } from '@/lib/auth';
import { generateRecoveryCode, randomToken, tokenHash } from '@/lib/crypto';
import { bump } from '@/lib/realtime-server';
import { CONSENT_VERSION } from '@/lib/consent';

const thisYear = new Date().getFullYear();
const Body = z.object({
  code: z.string().trim().toUpperCase().max(12),
  nickname: z.string().trim().max(20),
  birthYear: z.number().int().min(1930).max(thisYear),
  gender: z.enum(['male', 'female', 'other']),
  prefGender: z.enum(['male', 'female', 'any']),
  prefAgeMin: z.number().int().min(19).max(99).nullable(),
  prefAgeMax: z.number().int().min(19).max(99).nullable(),
  mbti: z.string().regex(/^[EI][NS][TF][JP]$/).nullable(),
  purpose: z.enum(['romance', 'friend', 'talk', 'open']),
  intro: z.string().trim().max(60).nullable(),
  consents: z.object({ adult: z.literal(true), privacy: z.literal(true), hostView: z.literal(true) }),
});

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const ip = clientIp(req);
  await assertNotLimited(`code:${ip}`, 30, 600);
  const b = await readBody(req, Body);
  checkNickname(b.nickname);
  if (!isAdult(b.birthYear)) throw new ApiError(403, '미열 인연연구소는 성인(연 나이 19세 이상)만 참여할 수 있습니다.', 'minor');
  if (b.prefAgeMin && b.prefAgeMax && b.prefAgeMin > b.prefAgeMax) throw new ApiError(400, '선호 연령대 범위를 확인해 주세요.');

  const cur = await currentParticipant();

  const token = randomToken();
  const recovery = generateRecoveryCode();
  const result = await sql.begin(async (tx) => {
    const [c] = await tx<{ id: string; event_id: string; kind: string; usable: boolean; status: string }[]>`
      select c.id, c.event_id, c.kind, e.status,
        (c.revoked_at is null and c.expires_at > now() and (c.max_uses is null or c.use_count < c.max_uses) and e.status = 'open') as usable
      from entry_codes c join events e on e.id = c.event_id where c.code = ${b.code} for update of c`;
    if (!c) return { error: 'bad_code' as const };
    if (cur && cur.ev.id === c.event_id) return { existing: true as const, eventId: c.event_id };
    if (!c.usable) return { error: 'unusable' as const };
    const [dup] = await tx`select 1 from participants where event_id = ${c.event_id} and nickname_key = ${normalizeNickname(b.nickname)}`;
    if (dup) return { error: 'dup_nick' as const };
    const [p] = await tx<{ id: string }[]>`
      insert into participants (event_id, nickname, nickname_key, kind, entry_code_id, gender, birth_year, pref_gender,
        pref_age_min, pref_age_max, mbti, purpose, intro, consent_version, consent_at, host_view_consent, token_hash, recovery_hash)
      values (${c.event_id}, ${b.nickname}, ${normalizeNickname(b.nickname)}, ${c.kind}, ${c.id}, ${b.gender}, ${b.birthYear},
        ${b.prefGender}, ${b.prefAgeMin}, ${b.prefAgeMax}, ${b.mbti}, ${b.purpose}, ${b.intro || null}, ${CONSENT_VERSION}, now(), true,
        ${tokenHash(token)}, ${tokenHash(recovery)})
      returning id`;
    await tx`update entry_codes set use_count = use_count + 1 where id = ${c.id}`;
    return { created: true as const, eventId: c.event_id, pid: p.id };
  });

  if ('error' in result) {
    if (result.error === 'bad_code') { await recordFailure(`code:${ip}`); throw new ApiError(404, '입장 코드를 찾을 수 없습니다.', 'bad_code'); }
    if (result.error === 'unusable') throw new ApiError(410, '사용할 수 없는 입장 코드입니다. 매장에 안내된 최신 코드를 확인해 주세요.', 'code_unusable');
    throw new ApiError(409, '이미 이 회차에서 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.', 'dup_nick');
  }
  if ('existing' in result) return json({ ok: true, existing: true });
  await setParticipantCookie(token);
  await bump(result.eventId);
  return json({ ok: true, recoveryCode: recovery });
});
