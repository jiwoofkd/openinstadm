import 'server-only';
import { sql } from './db';
import { ApiError } from './http';

/** windowSec 동안 key 의 실패가 limit 회 이상이면 차단 */
export async function assertNotLimited(key: string, limit: number, windowSec: number) {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from rate_limits where key = ${key} and at > now() - make_interval(secs => ${windowSec})`;
  if (r.n >= limit) throw new ApiError(429, '시도 횟수가 너무 많습니다. 잠시 후 다시 시도해 주세요.', 'rate_limited');
}
export async function recordFailure(key: string) {
  await sql`insert into rate_limits (key) values (${key})`;
}
