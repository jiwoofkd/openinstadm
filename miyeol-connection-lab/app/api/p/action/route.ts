import { z } from 'zod';
import type { TransactionSql } from 'postgres';
import { handle, json, readBody, assertSameOrigin, ApiError } from '@/lib/http';
import { requireParticipant, clearParticipantCookie } from '@/lib/auth';
import { sql } from '@/lib/db';
import { bump } from '@/lib/realtime-server';
import { computeType, validAnswers } from '@/lib/quiz';
import { blockedSetFor, finalMutualFor, resultsRevealed } from '@/lib/participant-state';
import { encrypt, randomToken } from '@/lib/crypto';

const uuid = z.string().uuid();
const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ballot'), round: z.enum(['first', 'middle', 'final']), targets: z.array(uuid).max(5), none: z.boolean() }),
  z.object({ type: z.literal('quiz'), answers: z.record(z.string(), z.number().int().min(1).max(5)) }),
  z.object({
    type: z.literal('profile'),
    intro: z.string().trim().max(60).nullable(),
    mbti: z.string().regex(/^[EI][NS][TF][JP]$/).nullable(),
    purpose: z.enum(['romance', 'friend', 'talk', 'open']),
    prefGender: z.enum(['male', 'female', 'any']),
    prefAgeMin: z.number().int().min(19).max(99).nullable(),
    prefAgeMax: z.number().int().min(19).max(99).nullable(),
  }),
  z.object({ type: z.literal('letter'), to: uuid, body: z.string().trim().min(1, '내용을 입력해 주세요.').max(300, '편지는 300자까지 쓸 수 있어요.'), anonymous: z.boolean() }),
  z.object({ type: z.literal('letter_read'), id: uuid }),
  z.object({ type: z.literal('balance'), questionId: uuid, choice: z.enum(['a', 'b']) }),
  z.object({ type: z.literal('mission_done'), id: uuid, done: z.boolean() }),
  z.object({ type: z.literal('contact'), targetId: uuid, contact: z.string().trim().min(2, '연락처를 입력해 주세요.').max(80) }),
  z.object({ type: z.literal('contact_revoke'), targetId: uuid }),
  z.object({ type: z.literal('after'), targetId: uuid, message: z.string().trim().max(200).nullable() }),
  z.object({ type: z.literal('after_respond'), id: uuid, accept: z.boolean() }),
  z.object({ type: z.literal('after_cancel'), id: uuid }),
  z.object({ type: z.literal('block'), targetId: uuid }),
  z.object({ type: z.literal('unblock'), targetId: uuid }),
  z.object({ type: z.literal('report'), targetId: uuid.nullable(), reason: z.enum(['harassment', 'inappropriate', 'fake', 'minor', 'other']), detail: z.string().trim().max(500).nullable() }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('return') }),
  z.object({ type: z.literal('withdraw') }),
]);

type Tx = TransactionSql<Record<string, never>>;
/**
 * target 을 향한 호감 선택을 지운다. 그 사람이 유일한 선택이었다면 해당 표를 삭제해
 * "미응답" 상태로 되돌린다 (임의로 "선택하지 않음"으로 바꾸지 않음). voterId 지정 시 그 사람의 표만.
 */
async function removeTarget(tx: Tx, eventId: string, target: string, voterId?: string) {
  const v = voterId ?? null;
  await tx`delete from ballots where event_id = ${eventId} and targets = array[${target}::uuid]
    and voter_id = coalesce(${v}::uuid, voter_id)`;
  await tx`update ballots set targets = array_remove(targets, ${target}::uuid)
    where event_id = ${eventId} and ${target}::uuid = any(targets) and voter_id = coalesce(${v}::uuid, voter_id)`;
}

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const { p, ev } = await requireParticipant();
  const a = await readBody(req, Action);
  const open = ev.status === 'open';
  const needOpen = () => { if (!open) throw new ApiError(409, ev.status === 'draft' ? '회차가 아직 시작되지 않았습니다.' : '회차가 종료되었습니다.'); };
  const needActive = () => {
    if (p.status !== 'active') throw new ApiError(409, '퇴장 상태입니다. 다시 참여하기를 눌러 주세요.', 'not_active');
    if (ev.require_id_check && !p.id_checked) throw new ApiError(403, '사회자의 신분증 확인 후 이용할 수 있어요.', 'id_check_required');
  };
  const sameEventTarget = async (id: string, statuses = ['active']) => {
    if (id === p.id) throw new ApiError(400, '자기 자신은 선택할 수 없습니다.');
    const [t] = await sql`select id from participants where id = ${id} and event_id = ${ev.id} and status = any(${statuses}::text[])`;
    if (!t) throw new ApiError(404, '현재 참여 중인 참가자가 아닙니다.');
  };
  const mutualCheck = async (targetId: string) => {
    if (!resultsRevealed(ev)) throw new ApiError(409, '아직 결과가 공개되지 않았습니다.');
    const { set } = await blockedSetFor(p.id);
    const mutual = await finalMutualFor(p, set);
    if (!mutual.includes(targetId)) throw new ApiError(403, '상호 호감이 확인된 상대에게만 가능합니다.');
  };

  switch (a.type) {
    case 'ballot': {
      needOpen(); needActive();
      const state = ev[`round_${a.round}` as 'round_first'];
      if (state !== 'open') throw new ApiError(409, state === 'closed' ? '이 라운드의 선택이 마감되었습니다.' : '아직 이 라운드의 선택이 시작되지 않았습니다.', 'round_not_open');
      const targets = [...new Set(a.targets)];
      if (a.none && targets.length) throw new ApiError(400, '"선택하지 않음"과 상대 선택은 함께 할 수 없습니다.');
      if (!a.none && !targets.length) throw new ApiError(400, '상대를 선택하거나 "선택하지 않음"을 눌러 주세요.');
      if (targets.length > ev.max_picks) throw new ApiError(400, `최대 ${ev.max_picks}명까지 선택할 수 있어요.`);
      if (targets.length) {
        const { set } = await blockedSetFor(p.id);
        if (targets.some((t) => set.has(t) || t === p.id)) throw new ApiError(400, '선택할 수 없는 상대가 포함되어 있습니다.');
        const ok = await sql`select id from participants where event_id = ${ev.id} and status = 'active' and id = any(${targets}::uuid[])`;
        if (ok.length !== targets.length) throw new ApiError(409, '선택한 상대 중 퇴장한 참가자가 있습니다. 다시 선택해 주세요.', 'stale_target');
      }
      await sql.begin(async (tx) => {
        await tx`insert into ballots (voter_id, event_id, round, targets, is_none, updated_at)
          values (${p.id}, ${ev.id}, ${a.round}, ${targets}::uuid[], ${a.none}, now())
          on conflict (voter_id, round) do update set targets = excluded.targets, is_none = excluded.is_none, updated_at = now()`;
        await tx`insert into ballot_history (voter_id, event_id, round, targets, is_none) values (${p.id}, ${ev.id}, ${a.round}, ${targets}::uuid[], ${a.none})`;
      });
      break;
    }
    case 'quiz': {
      if (!validAnswers(a.answers)) throw new ApiError(400, '모든 문항에 답해 주세요.');
      const t = computeType(a.answers);
      await sql`update participants set answers = ${sql.json(a.answers)}, type_code = ${t.code}, quiz_done_at = now() where id = ${p.id}`;
      break;
    }
    case 'profile': {
      if (a.prefAgeMin && a.prefAgeMax && a.prefAgeMin > a.prefAgeMax) throw new ApiError(400, '선호 연령대 범위를 확인해 주세요.');
      await sql`update participants set intro = ${a.intro || null}, mbti = ${a.mbti}, purpose = ${a.purpose}, pref_gender = ${a.prefGender},
        pref_age_min = ${a.prefAgeMin}, pref_age_max = ${a.prefAgeMax} where id = ${p.id}`;
      break;
    }
    case 'letter': {
      needOpen(); needActive();
      if (!ev.letters_enabled) throw new ApiError(409, '지금은 비밀 우체국이 닫혀 있어요.');
      await sameEventTarget(a.to);
      const { set } = await blockedSetFor(p.id);
      if (set.has(a.to)) throw new ApiError(403, '편지를 보낼 수 없는 상대입니다.');
      await sql.begin(async (tx) => {
        await tx`select id from participants where id = ${p.id} for update`;
        const [c] = await tx<{ n: number }[]>`select count(*)::int as n from letters where sender_id = ${p.id}`;
        if (c.n >= ev.letter_limit) throw new ApiError(409, `편지는 회차당 ${ev.letter_limit}통까지 보낼 수 있어요.`);
        await tx`insert into letters (event_id, sender_id, recipient_id, body, anonymous) values (${ev.id}, ${p.id}, ${a.to}, ${a.body}, ${a.anonymous})`;
      });
      break;
    }
    case 'letter_read': {
      await sql`update letters set read_at = coalesce(read_at, now()) where id = ${a.id} and recipient_id = ${p.id}`;
      break;
    }
    case 'balance': {
      needOpen(); needActive();
      const [q] = await sql`select id from balance_questions where id = ${a.questionId} and event_id = ${ev.id} and status = 'open'`;
      if (!q) throw new ApiError(409, '투표가 마감된 질문입니다.', 'question_closed');
      await sql`insert into balance_votes (question_id, participant_id, choice) values (${a.questionId}, ${p.id}, ${a.choice})
        on conflict (question_id, participant_id) do update set choice = excluded.choice, updated_at = now()`;
      break;
    }
    case 'mission_done': {
      await sql`update missions set done_at = ${a.done ? sql`now()` : null} where id = ${a.id} and participant_id = ${p.id}`;
      break;
    }
    case 'contact': {
      await mutualCheck(a.targetId);
      await sql`insert into contact_consents (owner_id, target_id, event_id, contact_enc) values (${p.id}, ${a.targetId}, ${ev.id}, ${encrypt(a.contact)})
        on conflict (owner_id, target_id) do update set contact_enc = excluded.contact_enc, created_at = now()`;
      break;
    }
    case 'contact_revoke': {
      await sql`delete from contact_consents where owner_id = ${p.id} and target_id = ${a.targetId}`;
      break;
    }
    case 'after': {
      await mutualCheck(a.targetId);
      await sql`insert into after_requests (event_id, from_id, to_id, message) values (${ev.id}, ${p.id}, ${a.targetId}, ${a.message || null})
        on conflict (from_id, to_id) do update set message = excluded.message, status = 'pending', created_at = now(), responded_at = null`;
      break;
    }
    case 'after_respond': {
      const r = await sql`update after_requests set status = ${a.accept ? 'accepted' : 'declined'}, responded_at = now()
        where id = ${a.id} and to_id = ${p.id} and status = 'pending' returning id`;
      if (!r.length) throw new ApiError(404, '응답할 수 있는 신청이 없습니다.');
      break;
    }
    case 'after_cancel': {
      await sql`update after_requests set status = 'cancelled' where id = ${a.id} and from_id = ${p.id} and status = 'pending'`;
      break;
    }
    case 'block': {
      await sameEventTarget(a.targetId, ['active', 'left', 'banned']);
      await sql.begin(async (tx) => {
        await tx`insert into blocks (blocker_id, blocked_id, event_id) values (${p.id}, ${a.targetId}, ${ev.id}) on conflict do nothing`;
        // 차단 시 서로를 향한 호감 선택과 계류 중인 애프터 신청을 정리
        await removeTarget(tx, ev.id, a.targetId, p.id);
        await removeTarget(tx, ev.id, p.id, a.targetId);
        await tx`update after_requests set status = 'cancelled' where status = 'pending' and ((from_id = ${p.id} and to_id = ${a.targetId}) or (from_id = ${a.targetId} and to_id = ${p.id}))`;
        await tx`delete from contact_consents where (owner_id = ${p.id} and target_id = ${a.targetId}) or (owner_id = ${a.targetId} and target_id = ${p.id})`;
      });
      break;
    }
    case 'unblock': {
      await sql`delete from blocks where blocker_id = ${p.id} and blocked_id = ${a.targetId}`;
      break;
    }
    case 'report': {
      if (a.targetId) await sameEventTarget(a.targetId, ['active', 'left', 'banned', 'withdrawn']);
      await sql`insert into reports (event_id, reporter_id, target_id, reason, detail) values (${ev.id}, ${p.id}, ${a.targetId}, ${a.reason}, ${a.detail || null})`;
      break;
    }
    case 'leave': {
      await sql`update participants set status = 'left', left_at = now() where id = ${p.id} and status = 'active'`;
      break;
    }
    case 'return': {
      needOpen();
      await sql`update participants set status = 'active', left_at = null where id = ${p.id} and status = 'left'`;
      break;
    }
    case 'withdraw': {
      // 참여 철회: 개인 데이터 즉시 삭제, 집계용 최소 흔적만 남김 (신고 기록은 안전을 위해 보존)
      await sql.begin(async (tx) => {
        await tx`delete from ballots where voter_id = ${p.id}`;
        await tx`delete from ballot_history where voter_id = ${p.id}`;
        await removeTarget(tx, ev.id, p.id);
        await tx`delete from letters where sender_id = ${p.id} or recipient_id = ${p.id}`;
        await tx`delete from balance_votes where participant_id = ${p.id}`;
        await tx`delete from missions where participant_id = ${p.id}`;
        await tx`delete from contact_consents where owner_id = ${p.id} or target_id = ${p.id}`;
        await tx`delete from after_requests where from_id = ${p.id} or to_id = ${p.id}`;
        await tx`delete from blocks where blocker_id = ${p.id} or blocked_id = ${p.id}`;
        await tx`update participants set status = 'withdrawn', withdrawn_at = now(), nickname = '철회한 참가자',
          nickname_key = ${'withdrawn:' + p.id}, gender = null, birth_year = null, pref_gender = null, pref_age_min = null,
          pref_age_max = null, mbti = null, purpose = null, intro = null, answers = null, type_code = null,
          token_hash = ${'revoked:' + randomToken()}, recovery_hash = 'revoked' where id = ${p.id}`;
      });
      await clearParticipantCookie();
      await bump(ev.id);
      return json({ ok: true, withdrawn: true });
    }
  }
  await bump(ev.id);
  return json({ ok: true });
});
