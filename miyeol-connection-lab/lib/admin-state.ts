import 'server-only';
import { sql } from './db';
import type { EventRow } from './auth';
import { ageBand, mutualPairs, ROUNDS } from './rules';
import { typeInfo } from './quiz';

export async function buildAdminState(ev: EventRow) {
  const now = Date.now();
  const participants = await sql<{
    id: string; nickname: string; kind: string; status: string; gender: string | null; birth_year: number | null;
    pref_gender: string | null; pref_age_min: number | null; pref_age_max: number | null; mbti: string | null;
    purpose: string | null; intro: string | null; answers: Record<string, number> | null; type_code: string | null;
    quiz_done_at: string | null; id_checked: boolean; last_seen_at: string; created_at: string; left_at: string | null;
  }[]>`
    select id, nickname, kind, status, gender, birth_year, pref_gender, pref_age_min, pref_age_max, mbti, purpose, intro,
      answers, type_code, quiz_done_at, id_checked, last_seen_at, created_at, left_at
    from participants where event_id = ${ev.id} order by created_at`;

  const ballots = await sql<{ voter_id: string; round: string; targets: string[]; is_none: boolean; updated_at: string }[]>`
    select voter_id, round, targets, is_none, updated_at from ballots where event_id = ${ev.id}`;
  const history = await sql<{ id: string; voter_id: string; round: string; targets: string[]; is_none: boolean; created_at: string }[]>`
    select id::text, voter_id, round, targets, is_none, created_at from ballot_history where event_id = ${ev.id} order by created_at desc limit 500`;

  const eligible = new Set(participants.filter((p) => p.status === 'active' || p.status === 'left').map((p) => p.id));
  const rounds = Object.fromEntries(ROUNDS.map((r) => {
    const rb = ballots.filter((b) => b.round === r && eligible.has(b.voter_id));
    const pairs = mutualPairs(rb.filter((b) => !b.is_none));
    const voted = new Set(rb.map((b) => b.voter_id));
    const nonResponders = participants.filter((p) => p.status === 'active' && !voted.has(p.id)).map((p) => p.id);
    return [r, { ballots: rb, mutual: pairs, nonResponders }];
  }));

  const questions = await sql`
    select q.id, q.prompt, q.option_a, q.option_b, q.sort, q.status, q.opened_at, q.closed_at,
      count(v.*) filter (where v.choice = 'a')::int as a, count(v.*) filter (where v.choice = 'b')::int as b
    from balance_questions q left join balance_votes v on v.question_id = q.id
    where q.event_id = ${ev.id} group by q.id order by q.sort, q.created_at`;

  const codes = await sql`
    select id, code, kind, label, max_uses, use_count, expires_at, revoked_at, created_at,
      (revoked_at is null and expires_at > now() and (max_uses is null or use_count < max_uses)) as usable
    from entry_codes where event_id = ${ev.id} order by created_at desc`;

  const missions = await sql`select id, participant_id, body, done_at, created_at from missions where event_id = ${ev.id} order by created_at desc`;
  const letters = await sql`select id, sender_id, recipient_id, body, anonymous, hidden, read_at, created_at from letters where event_id = ${ev.id} order by created_at desc`;
  const reports = await sql`select id, reporter_id, target_id, reason, detail, status, admin_note, created_at, resolved_at from reports where event_id = ${ev.id} order by created_at desc`;
  const blocks = await sql`select blocker_id, blocked_id, created_at from blocks where event_id = ${ev.id}`;
  const afters = await sql`select id, from_id, to_id, status, created_at from after_requests where event_id = ${ev.id}`;
  // 연락처 "내용"은 관리자에게도 노출하지 않는다. 교환 건수만.
  const [contactStats] = await sql<{ shared: number; exchanged: number }[]>`
    select count(*)::int as shared,
      count(*) filter (where exists (select 1 from contact_consents c2 where c2.owner_id = c.target_id and c2.target_id = c.owner_id))::int / 2 as exchanged
    from contact_consents c where event_id = ${ev.id}`;

  return {
    event: { ...ev, version: Number(ev.version) },
    participants: participants.map((p) => ({
      ...p,
      ageBand: ageBand(p.birth_year),
      age: p.birth_year ? new Date().getFullYear() - p.birth_year : null,
      type: typeInfo(p.type_code),
      online: p.status === 'active' && now - new Date(p.last_seen_at).getTime() < 90_000,
    })),
    rounds,
    history,
    questions,
    codes,
    missions,
    letters,
    reports,
    blocks,
    afters,
    contactStats,
    stats: computeStats(participants, ballots, questions as unknown as { a: number; b: number }[], letters.length, reports.length),
    serverTime: new Date().toISOString(),
  };
}

/** 개인을 식별할 수 없는 집계만 포함 */
export function computeStats(
  participants: { status: string; kind: string; gender: string | null; birth_year: number | null; purpose: string | null; type_code: string | null; quiz_done_at: string | null; id?: string }[],
  ballots: { voter_id: string; round: string; targets: string[]; is_none: boolean }[],
  questions: { a: number; b: number }[],
  letterCount: number,
  reportCount: number,
) {
  const count = <T extends string>(arr: (T | null | undefined)[]) => {
    const m: Record<string, number> = {};
    for (const x of arr) { const k = x ?? '미입력'; m[k] = (m[k] || 0) + 1; }
    return m;
  };
  const joined = participants.filter((p) => p.status !== 'withdrawn');
  const byRound = Object.fromEntries(ROUNDS.map((r) => {
    const rb = ballots.filter((b) => b.round === r);
    return [r, { submitted: rb.length, none: rb.filter((b) => b.is_none).length, mutualPairs: mutualPairs(rb.filter((b) => !b.is_none)).length }];
  }));
  return {
    total: participants.length,
    active: participants.filter((p) => p.status === 'active').length,
    left: participants.filter((p) => p.status === 'left').length,
    withdrawn: participants.filter((p) => p.status === 'withdrawn').length,
    banned: participants.filter((p) => p.status === 'banned').length,
    byKind: count(joined.map((p) => p.kind)),
    byGender: count(joined.map((p) => p.gender)),
    byAgeBand: count(joined.map((p) => (p.birth_year ? ageBand(p.birth_year).split(' ')[0] : null))),
    byPurpose: count(joined.map((p) => p.purpose)),
    byType: count(joined.map((p) => p.type_code)),
    quizDone: joined.filter((p) => p.quiz_done_at).length,
    rounds: byRound,
    balanceVotes: questions.reduce((s, q) => s + q.a + q.b, 0),
    letters: letterCount,
    reports: reportCount,
  };
}
