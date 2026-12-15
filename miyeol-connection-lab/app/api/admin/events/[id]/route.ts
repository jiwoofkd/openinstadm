import { handle, json, ApiError } from '@/lib/http';
import { requireAdmin, type EventRow } from '@/lib/auth';
import { sql } from '@/lib/db';
import { buildAdminState } from '@/lib/admin-state';

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError(404, '회차를 찾을 수 없습니다.');
  const [ev] = await sql<EventRow[]>`select * from events where id = ${id}`;
  if (!ev) throw new ApiError(404, '회차를 찾을 수 없습니다.');
  const v = Number(new URL(req.url).searchParams.get('v') || 0);
  if (v && v === Number(ev.version)) return json({ unchanged: true, version: v });
  // 개인 데이터 열람 감사 기록 (관리자·회차별 10분에 1회)
  const [recent] = await sql`select 1 from audit_log where admin_id = ${admin.id} and event_id = ${id} and action = 'view_dashboard' and created_at > now() - interval '10 minutes'`;
  if (!recent) await sql`insert into audit_log (admin_id, event_id, action) values (${admin.id}, ${id}, 'view_dashboard')`;
  const state = await buildAdminState(JSON.parse(JSON.stringify(ev)));
  return json({ ...state, admin: { username: admin.username, role: admin.role } });
});
