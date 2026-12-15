import { handle, json } from '@/lib/http';
import { requireParticipant } from '@/lib/auth';
import { buildParticipantState } from '@/lib/participant-state';
import { sql } from '@/lib/db';

export const GET = handle(async (req: Request) => {
  const { p, ev } = await requireParticipant();
  const v = Number(new URL(req.url).searchParams.get('v') || 0);
  const now = Date.now();
  if (Date.now() - new Date(p.last_seen_at).getTime() > 30_000) {
    await sql`update participants set last_seen_at = now() where id = ${p.id}`;
  }
  const reveal = ev.results_reveal_at ? new Date(ev.results_reveal_at).getTime() : null;
  const revealEdge = reveal !== null && reveal <= now && reveal > now - 120_000;
  if (v && v === Number(ev.version) && !revealEdge) return json({ unchanged: true, version: v });
  return json(await buildParticipantState(p, ev));
});
