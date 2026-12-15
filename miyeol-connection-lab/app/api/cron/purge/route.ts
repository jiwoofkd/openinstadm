import { handle, json, ApiError } from '@/lib/http';
import { sql } from '@/lib/db';
import { env } from '@/lib/env';

// Vercel Cron 은 Authorization: Bearer ${CRON_SECRET} 헤더를 보낸다.
export const GET = handle(async (req: Request) => {
  if (!env.cronSecret || req.headers.get('authorization') !== `Bearer ${env.cronSecret}`) throw new ApiError(401, 'unauthorized');
  const [r] = await sql<{ n: number }[]>`select purge_expired_events() as n`;
  return json({ purgedEvents: r.n });
});
