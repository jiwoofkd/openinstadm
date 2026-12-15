import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, clientIp, ApiError } from '@/lib/http';
import { assertNotLimited, recordFailure } from '@/lib/rate-limit';
import { lookupCode, checkNickname } from '@/lib/join';
import { sql } from '@/lib/db';
import { normalizeNickname } from '@/lib/rules';
import { currentParticipant } from '@/lib/auth';

const Body = z.object({ code: z.string().trim().toUpperCase().max(12), nickname: z.string().trim().max(20).optional() });

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const ip = clientIp(req);
  await assertNotLimited(`code:${ip}`, 30, 600);
  const { code, nickname } = await readBody(req, Body);
  const info = await lookupCode(code);
  if (!info) {
    await recordFailure(`code:${ip}`);
    throw new ApiError(404, '입장 코드를 찾을 수 없습니다. 매장에 안내된 코드를 다시 확인해 주세요.', 'bad_code');
  }
  // 이미 이 회차에 참가 중인 기기면 그대로 복귀
  const cur = await currentParticipant();
  const already = cur && cur.ev.id === info.event_id;
  if (!info.usable && !already) throw new ApiError(410, info.reason || '사용할 수 없는 코드입니다.', 'code_unusable');
  let nicknameAvailable: boolean | undefined;
  if (nickname) {
    checkNickname(nickname);
    const [r] = await sql`select 1 from participants where event_id = ${info.event_id} and nickname_key = ${normalizeNickname(nickname)}`;
    nicknameAvailable = !r;
  }
  return json({ event: { title: info.title, venue: info.venue }, kind: info.kind, alreadyJoined: !!already, nicknameAvailable });
});
