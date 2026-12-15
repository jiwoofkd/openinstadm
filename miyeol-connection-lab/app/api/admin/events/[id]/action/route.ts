import { z } from 'zod';
import { handle, json, readBody, assertSameOrigin, ApiError } from '@/lib/http';
import { requireAdmin, audit, type EventRow } from '@/lib/auth';
import { sql } from '@/lib/db';
import { bump } from '@/lib/realtime-server';
import { createCode, snapshotStats } from '@/lib/event-admin';
import { MISSION_TEMPLATES } from '@/lib/defaults';
import { mutualPreference } from '@/lib/rules';
import { similarity } from '@/lib/quiz';

const uuid = z.string().uuid();
const iso = z.string().datetime({ offset: true });
const Action = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('update_event'), title: z.string().trim().min(1).max(60), venue: z.string().trim().min(1).max(60),
    startsAt: iso, endsAt: iso, maxPicks: z.number().int().min(1).max(5), lettersEnabled: z.boolean(),
    letterLimit: z.number().int().min(0).max(20), requireIdCheck: z.boolean(), retentionDays: z.number().int().min(0).max(90),
  }),
  z.object({ type: z.literal('set_status'), status: z.enum(['open', 'closed']) }),
  z.object({ type: z.literal('round'), round: z.enum(['first', 'middle', 'final']), state: z.enum(['pending', 'open', 'closed']) }),
  z.object({ type: z.literal('reveal'), at: iso.nullable() }),
  z.object({ type: z.literal('code_create'), kind: z.enum(['walkin', 'reservation']), count: z.number().int().min(1).max(60), ttlMinutes: z.number().int().min(5).max(60 * 24 * 14), label: z.string().trim().max(40).nullable() }),
  z.object({ type: z.literal('code_revoke'), id: uuid }),
  z.object({ type: z.literal('participant_update'), id: uuid, status: z.enum(['active', 'left', 'banned']).optional(), idChecked: z.boolean().optional() }),
  z.object({ type: z.literal('question_create'), prompt: z.string().trim().min(1).max(120), a: z.string().trim().min(1).max(60), b: z.string().trim().min(1).max(60) }),
  z.object({ type: z.literal('question_update'), id: uuid, prompt: z.string().trim().min(1).max(120), a: z.string().trim().min(1).max(60), b: z.string().trim().min(1).max(60) }),
  z.object({ type: z.literal('question_delete'), id: uuid }),
  z.object({ type: z.literal('question_open'), id: uuid }),
  z.object({ type: z.literal('question_close'), id: uuid }),
  z.object({ type: z.literal('question_reset'), id: uuid }),
  z.object({ type: z.literal('mission_send'), participantIds: z.array(uuid).min(1).max(200), body: z.string().trim().min(1).max(200) }),
  z.object({ type: z.literal('mission_random') }),
  z.object({ type: z.literal('mission_delete'), id: uuid }),
  z.object({ type: z.literal('letter_hide'), id: uuid, hidden: z.boolean() }),
  z.object({ type: z.literal('report_update'), id: uuid, status: z.enum(['open', 'resolved', 'dismissed']), note: z.string().trim().max(300).nullable() }),
  z.object({ type: z.literal('purge_now') }),
  z.object({ type: z.literal('delete_test_event') }),
]);

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(req);
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  const [ev] = await sql<EventRow[]>`select * from events where id = ${id}`;
  if (!ev) throw new ApiError(404, '회차를 찾을 수 없습니다.');
  if (ev.status === 'purged') throw new ApiError(409, '데이터가 삭제된 회차입니다.');
  const a = await readBody(req, Action);
  const pInEvent = async (pid: string) => {
    const [r] = await sql`select id from participants where id = ${pid} and event_id = ${id}`;
    if (!r) throw new ApiError(404, '참가자를 찾을 수 없습니다.');
  };
  const qInEvent = async (qid: string) => {
    const [r] = await sql`select id, status from balance_questions where id = ${qid} and event_id = ${id}`;
    if (!r) throw new ApiError(404, '질문을 찾을 수 없습니다.');
    return r;
  };
  let extra: Record<string, unknown> = {};

  switch (a.type) {
    case 'update_event': {
      await sql`update events set title = ${a.title}, venue = ${a.venue}, starts_at = ${new Date(a.startsAt)}, ends_at = ${new Date(a.endsAt)},
        max_picks = ${a.maxPicks}, letters_enabled = ${a.lettersEnabled}, letter_limit = ${a.letterLimit},
        require_id_check = ${a.requireIdCheck}, retention_days = ${a.retentionDays},
        purge_after = case when closed_at is not null then closed_at + make_interval(days => ${a.retentionDays}) else purge_after end
        where id = ${id}`;
      break;
    }
    case 'set_status': {
      if (a.status === 'open') {
        await sql`update events set status = 'open', closed_at = null, purge_after = null where id = ${id}`;
      } else {
        const stats = await snapshotStats(id);
        await sql.begin(async (tx) => {
          await tx`update events set status = 'closed', closed_at = now(), purge_after = now() + make_interval(days => retention_days),
            round_first = case when round_first = 'open' then 'closed' else round_first end,
            round_middle = case when round_middle = 'open' then 'closed' else round_middle end,
            round_final = case when round_final = 'open' then 'closed' else round_final end,
            stats_snapshot = ${sql.json(stats)} where id = ${id}`;
          await tx`update entry_codes set revoked_at = coalesce(revoked_at, now()) where event_id = ${id}`;
          await tx`update balance_questions set status = 'closed', closed_at = now() where event_id = ${id} and status = 'open'`;
        });
      }
      break;
    }
    case 'round': {
      const col = sql(`round_${a.round}`);
      await sql`update events set ${col} = ${a.state} where id = ${id}`;
      break;
    }
    case 'reveal': {
      await sql`update events set results_reveal_at = ${a.at ? new Date(a.at) : null} where id = ${id}`;
      break;
    }
    case 'code_create': {
      const exp = new Date(Date.now() + a.ttlMinutes * 60_000);
      const created = [];
      for (let i = 0; i < a.count; i++) {
        created.push(await createCode(sql, id, a.kind, exp, a.kind === 'reservation' ? 1 : null,
          a.label ? (a.count > 1 ? `${a.label} #${i + 1}` : a.label) : null));
      }
      extra = { codes: created.map((c) => c.code) };
      break;
    }
    case 'code_revoke': {
      await sql`update entry_codes set revoked_at = now() where id = ${a.id} and event_id = ${id} and revoked_at is null`;
      break;
    }
    case 'participant_update': {
      await pInEvent(a.id);
      if (a.status) {
        await sql`update participants set status = ${a.status}, left_at = ${a.status === 'left' ? sql`now()` : null}
          where id = ${a.id} and status <> 'withdrawn'`;
        if (a.status === 'banned') {
          await sql`update participants set token_hash = ${'banned:' + crypto.randomUUID()} where id = ${a.id}`;
        }
      }
      if (a.idChecked !== undefined) await sql`update participants set id_checked = ${a.idChecked} where id = ${a.id}`;
      break;
    }
    case 'question_create': {
      await sql`insert into balance_questions (event_id, prompt, option_a, option_b, sort)
        values (${id}, ${a.prompt}, ${a.a}, ${a.b}, coalesce((select max(sort) + 1 from balance_questions where event_id = ${id}), 0))`;
      break;
    }
    case 'question_update': {
      await qInEvent(a.id);
      await sql`update balance_questions set prompt = ${a.prompt}, option_a = ${a.a}, option_b = ${a.b} where id = ${a.id}`;
      break;
    }
    case 'question_delete': {
      await qInEvent(a.id);
      await sql`delete from balance_questions where id = ${a.id}`;
      break;
    }
    case 'question_open': {
      await qInEvent(a.id);
      if (ev.status !== 'open') throw new ApiError(409, '진행 중인 회차에서만 게임을 시작할 수 있습니다.');
      await sql.begin(async (tx) => {
        await tx`update balance_questions set status = 'closed', closed_at = now() where event_id = ${id} and status = 'open'`;
        await tx`update balance_questions set status = 'open', opened_at = now(), closed_at = null where id = ${a.id}`;
      });
      break;
    }
    case 'question_close': {
      await qInEvent(a.id);
      await sql`update balance_questions set status = 'closed', closed_at = now() where id = ${a.id}`;
      break;
    }
    case 'question_reset': {
      await qInEvent(a.id);
      await sql.begin(async (tx) => {
        await tx`delete from balance_votes where question_id = ${a.id}`;
        await tx`update balance_questions set status = 'ready', opened_at = null, closed_at = null where id = ${a.id}`;
      });
      break;
    }
    case 'mission_send': {
      const ok = await sql`select id from participants where event_id = ${id} and status in ('active','left') and id = any(${a.participantIds}::uuid[])`;
      for (const r of ok) await sql`insert into missions (event_id, participant_id, body) values (${id}, ${r.id}, ${a.body})`;
      extra = { sent: ok.length };
      break;
    }
    case 'mission_random': {
      // 각 활성 참가자에게 선호 조건이 맞고 응답 유사도가 높은 상대를 짝지어 미션 전송 (차단 관계 제외)
      const ps = await sql<{ id: string; nickname: string; gender: string | null; birth_year: number | null; pref_gender: string | null; pref_age_min: number | null; pref_age_max: number | null; answers: Record<string, number> | null }[]>`
        select id, nickname, gender, birth_year, pref_gender, pref_age_min, pref_age_max, answers from participants where event_id = ${id} and status = 'active'`;
      const bl = await sql<{ blocker_id: string; blocked_id: string }[]>`select blocker_id, blocked_id from blocks where event_id = ${id}`;
      const isBlocked = (x: string, y: string) => bl.some((b) => (b.blocker_id === x && b.blocked_id === y) || (b.blocker_id === y && b.blocked_id === x));
      let sent = 0;
      for (const p of ps) {
        const cands = ps.filter((o) => o.id !== p.id && !isBlocked(p.id, o.id));
        if (!cands.length) continue;
        const scored = cands.map((o) => ({ o, s: (mutualPreference(p, o) ? 100 : 0) + (similarity(p.answers, o.answers) ?? 50) + Math.random() * 30 }))
          .sort((x, y) => y.s - x.s);
        const partner = scored[0].o;
        const tpl = MISSION_TEMPLATES[Math.floor(Math.random() * MISSION_TEMPLATES.length)];
        await sql`insert into missions (event_id, participant_id, body) values (${id}, ${p.id}, ${tpl.replace('{partner}', partner.nickname)})`;
        sent++;
      }
      extra = { sent };
      break;
    }
    case 'mission_delete': {
      await sql`delete from missions where id = ${a.id} and event_id = ${id}`;
      break;
    }
    case 'letter_hide': {
      await sql`update letters set hidden = ${a.hidden} where id = ${a.id} and event_id = ${id}`;
      break;
    }
    case 'report_update': {
      await sql`update reports set status = ${a.status}, admin_note = ${a.note}, resolved_at = ${a.status === 'open' ? null : sql`now()`}
        where id = ${a.id} and event_id = ${id}`;
      break;
    }
    case 'purge_now': {
      if (ev.status !== 'closed') throw new ApiError(409, '종료된 회차만 즉시 삭제할 수 있습니다.');
      await sql`update events set purge_after = now() where id = ${id}`;
      await sql`select purge_expired_events()`;
      await audit(admin.id, null, 'purge_now', { eventId: id, title: ev.title });
      return json({ ok: true });
    }
    case 'delete_test_event': {
      if (!ev.is_test) throw new ApiError(409, '테스트 회차만 통째로 삭제할 수 있습니다.');
      await sql`delete from events where id = ${id}`;
      await sql`insert into audit_log (admin_id, action, detail) values (${admin.id}, 'delete_test_event', ${sql.json({ eventId: id, title: ev.title })})`;
      return json({ ok: true, deleted: true });
    }
  }
  await audit(admin.id, id, a.type, a.type === 'mission_send' ? { count: a.participantIds.length } : (a as Record<string, unknown>));
  await bump(id);
  return json({ ok: true, ...extra });
});
