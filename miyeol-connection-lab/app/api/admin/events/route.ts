import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, ApiError } from '@/lib/http';
import { requireAdmin, audit } from '@/lib/auth';
import { sql } from '@/lib/db';
import { createCode, seedQuestions } from '@/lib/event-admin';

export const GET = handle(async () => {
  await requireAdmin();
  // 보관기간이 지난 회차 자동 삭제 (크론 백업)
  await sql`select purge_expired_events()`;
  const events = await sql`
    select e.id, e.title, e.venue, e.starts_at, e.ends_at, e.status, e.is_test, e.purge_after, e.created_at,
      (select count(*)::int from participants p where p.event_id = e.id and p.status in ('active','left')) as participants,
      e.stats_snapshot
    from events e order by e.starts_at desc limit 200`;
  return json({ events });
});

const Create = z.object({
  title: z.string().trim().min(1).max(60),
  venue: z.string().trim().min(1).max(60).default('미열 미아사거리점'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  isTest: z.boolean(),
  maxPicks: z.number().int().min(1).max(5).default(2),
  retentionDays: z.number().int().min(0).max(90).default(7),
});

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const admin = await requireAdmin();
  const b = await readBody(req, Create);
  const starts = new Date(b.startsAt), ends = new Date(b.endsAt);
  if (ends <= starts) throw new ApiError(400, '종료 시각은 시작 시각 이후여야 합니다.');
  const id = await sql.begin(async (tx) => {
    const [e] = await tx<{ id: string }[]>`
      insert into events (title, venue, starts_at, ends_at, is_test, max_picks, retention_days, created_by)
      values (${b.title}, ${b.venue}, ${starts}, ${ends}, ${b.isTest}, ${b.maxPicks}, ${b.isTest ? Math.min(b.retentionDays, 1) : b.retentionDays}, ${admin.id})
      returning id`;
    await seedQuestions(tx, e.id);
    await createCode(tx, e.id, 'walkin', new Date(ends.getTime() + 60 * 60 * 1000), null, '현장 공용 코드');
    return e.id;
  });
  await audit(admin.id, id, 'event_create', { title: b.title, isTest: b.isTest });
  return json({ id });
});
