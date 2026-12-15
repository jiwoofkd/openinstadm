import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, clientIp, ApiError } from '@/lib/http';
import { assertNotLimited, recordFailure } from '@/lib/rate-limit';
import { sql } from '@/lib/db';
import { verifyPassword } from '@/lib/crypto';
import { createAdminSession } from '@/lib/auth';

const Body = z.object({ username: z.string().trim().min(1).max(50), password: z.string().min(1).max(200) });
// 사용자가 없을 때도 같은 시간이 걸리도록 하는 더미 해시
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const ip = clientIp(req);
  const b = await readBody(req, Body);
  await assertNotLimited(`admin-ip:${ip}`, 10, 900);
  await assertNotLimited(`admin-user:${b.username}`, 5, 900);
  const [a] = await sql<{ id: string; password_hash: string }[]>`select id, password_hash from admins where username = ${b.username}`;
  const ok = verifyPassword(b.password, a?.password_hash ?? DUMMY) && !!a;
  if (!ok) {
    await recordFailure(`admin-ip:${ip}`);
    await recordFailure(`admin-user:${b.username}`);
    throw new ApiError(401, '아이디 또는 비밀번호가 올바르지 않습니다.');
  }
  await createAdminSession(a.id);
  await sql`insert into audit_log (admin_id, action, detail) values (${a.id}, 'login', ${sql.json({ ip })})`;
  return json({ ok: true });
});
