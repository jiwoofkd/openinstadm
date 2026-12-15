import 'server-only';
import { sql } from './db';
import { decrypt } from './crypto';
import type { EventRow, ParticipantRow } from './auth';
import { ageBand, mutualPairs, mutualPreference, GENDER_LABEL } from './rules';
import { similarity, typeInfo } from './quiz';

export function resultsRevealed(ev: Pick<EventRow, 'round_final' | 'results_reveal_at'>, now = new Date()) {
  return ev.round_final === 'closed' && !!ev.results_reveal_at && new Date(ev.results_reveal_at) <= now;
}

export async function blockedSetFor(pid: string) {
  const rows = await sql<{ blocker_id: string; blocked_id: string }[]>`
    select blocker_id, blocked_id from blocks where blocker_id = ${pid} or blocked_id = ${pid}`;
  const set = new Set<string>();
  const mine: string[] = [];
  for (const r of rows) {
    if (r.blocker_id === pid) { set.add(r.blocked_id); mine.push(r.blocked_id); } else set.add(r.blocker_id);
  }
  return { set, mine };
}

/** 최종 라운드 상호 호감 상대 id 목록 (공개 여부와 무관하게 계산) */
export async function finalMutualFor(p: Pick<ParticipantRow, 'id' | 'event_id'>, blocked: Set<string>) {
  const rows = await sql<{ voter_id: string; targets: string[] }[]>`
    select b.voter_id, b.targets from ballots b join participants x on x.id = b.voter_id
    where b.event_id = ${p.event_id} and b.round = 'final' and not b.is_none and x.status in ('active','left')`;
  return mutualPairs(rows)
    .filter(([a, b]) => a === p.id || b === p.id)
    .map(([a, b]) => (a === p.id ? b : a))
    .filter((id) => !blocked.has(id));
}

export async function buildParticipantState(p: ParticipantRow, ev: EventRow) {
  const now = new Date();
  const { set: blocked, mine: myBlocks } = await blockedSetFor(p.id);

  const others = await sql<ParticipantRow[]>`
    select id, nickname, gender, birth_year, pref_gender, pref_age_min, pref_age_max, mbti, purpose, intro,
           answers, type_code, status
    from participants where event_id = ${ev.id} and id <> ${p.id} and status in ('active','left')`;
  const nameOf = new Map(others.map((o) => [o.id, o.nickname]));

  const candidates = others
    .filter((o) => o.status === 'active' && !blocked.has(o.id))
    .map((o) => ({
      id: o.id,
      nickname: o.nickname,
      gender: o.gender ? GENDER_LABEL[o.gender] : '',
      ageBand: ageBand(o.birth_year, now),
      mbti: o.mbti,
      purpose: o.purpose,
      intro: o.intro,
      type: typeInfo(o.type_code),
      similarity: similarity(p.answers, o.answers),
      prefMatch: mutualPreference(p, o, now),
    }))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'));

  const recommendations = candidates
    .filter((c) => c.prefMatch && c.similarity !== null)
    .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
    .slice(0, 5)
    .map((c) => c.id);

  const ballots = await sql<{ round: string; targets: string[]; is_none: boolean; updated_at: string }[]>`
    select round, targets, is_none, updated_at from ballots where voter_id = ${p.id}`;

  const inbox = await sql<{ id: string; sender_id: string; body: string; anonymous: boolean; read_at: string | null; created_at: string }[]>`
    select id, sender_id, body, anonymous, read_at, created_at from letters
    where recipient_id = ${p.id} and not hidden order by created_at desc`;
  const outbox = await sql<{ id: string; recipient_id: string; body: string; anonymous: boolean; created_at: string; read_at: string | null }[]>`
    select id, recipient_id, body, anonymous, created_at, read_at from letters where sender_id = ${p.id} order by created_at desc`;

  const [q] = await sql<{ id: string; prompt: string; option_a: string; option_b: string; status: string }[]>`
    select id, prompt, option_a, option_b, status from balance_questions
    where event_id = ${ev.id} and status in ('open','closed') and opened_at is not null
    order by (status = 'open') desc, opened_at desc limit 1`;
  let balance = null;
  if (q) {
    const [t] = await sql<{ a: number; b: number; mine: string | null }[]>`
      select count(*) filter (where choice = 'a')::int as a, count(*) filter (where choice = 'b')::int as b,
             max(case when participant_id = ${p.id} then choice end) as mine
      from balance_votes where question_id = ${q.id}`;
    balance = { ...q, tally: { a: t.a, b: t.b }, myChoice: t.mine };
  }

  const missions = await sql`select id, body, done_at, created_at from missions where participant_id = ${p.id} order by created_at desc`;

  const revealed = resultsRevealed(ev, now);
  let results = null;
  if (revealed) {
    const mutualIds = await finalMutualFor(p, blocked);
    const contacts = await sql<{ owner_id: string; target_id: string; contact_enc: string }[]>`
      select owner_id, target_id, contact_enc from contact_consents
      where (owner_id = ${p.id} or target_id = ${p.id})`;
    const afters = await sql<{ id: string; from_id: string; to_id: string; message: string | null; status: string; created_at: string }[]>`
      select id, from_id, to_id, message, status, created_at from after_requests where from_id = ${p.id} or to_id = ${p.id}`;
    const info = await sql<{ id: string; nickname: string; type_code: string | null; status: string }[]>`
      select id, nickname, type_code, status from participants where id = any(${mutualIds}::uuid[])`;
    results = {
      matches: info.filter((m) => m.status !== 'withdrawn' && m.status !== 'banned').map((m) => {
        const mineC = contacts.find((c) => c.owner_id === p.id && c.target_id === m.id);
        const theirs = contacts.find((c) => c.owner_id === m.id && c.target_id === p.id);
        let theirContact: string | null = null;
        if (mineC && theirs) { try { theirContact = decrypt(theirs.contact_enc); } catch { theirContact = null; } }
        let myContact: string | null = null;
        if (mineC) { try { myContact = decrypt(mineC.contact_enc); } catch { myContact = null; } }
        return {
          id: m.id, nickname: m.nickname, type: typeInfo(m.type_code),
          iShared: !!mineC, myContact, theyShared: !!(mineC && theirs), theirContact,
          afterSent: afters.find((a) => a.from_id === p.id && a.to_id === m.id) ?? null,
          afterReceived: afters.find((a) => a.from_id === m.id && a.to_id === p.id) ?? null,
        };
      }),
    };
  }

  const myType = typeInfo(p.type_code);
  return {
    event: {
      id: ev.id, title: ev.title, venue: ev.venue, status: ev.status, startsAt: ev.starts_at, endsAt: ev.ends_at,
      rounds: { first: ev.round_first, middle: ev.round_middle, final: ev.round_final },
      revealAt: ev.results_reveal_at, revealed, maxPicks: ev.max_picks,
      lettersEnabled: ev.letters_enabled, letterLimit: ev.letter_limit, requireIdCheck: ev.require_id_check,
      version: Number(ev.version), purgeAfter: ev.purge_after,
    },
    me: {
      id: p.id, nickname: p.nickname, kind: p.kind, status: p.status, gender: p.gender, birthYear: p.birth_year,
      prefGender: p.pref_gender, prefAgeMin: p.pref_age_min, prefAgeMax: p.pref_age_max, mbti: p.mbti,
      purpose: p.purpose, intro: p.intro, quizDone: !!p.quiz_done_at, answers: p.answers, idChecked: p.id_checked,
      type: myType ? { ...myType, ...(p.answers ? { life: lifeOf(p.answers) } : {}) } : null,
    },
    candidates,
    recommendations,
    ballots: Object.fromEntries(ballots.map((b) => [b.round, { targets: b.targets, none: b.is_none, updatedAt: b.updated_at }])),
    letters: {
      inbox: inbox.map((l) => ({ id: l.id, body: l.body, readAt: l.read_at, createdAt: l.created_at, from: l.anonymous ? null : nameOf.get(l.sender_id) ?? '(퇴장한 참가자)' })),
      outbox: outbox.map((l) => ({ id: l.id, body: l.body, anonymous: l.anonymous, createdAt: l.created_at, read: !!l.read_at, to: nameOf.get(l.recipient_id) ?? '(퇴장한 참가자)' })),
      remaining: Math.max(0, ev.letter_limit - outbox.length),
    },
    balance,
    missions,
    blocks: myBlocks.map((id) => ({ id, nickname: nameOf.get(id) ?? '(퇴장한 참가자)' })),
    results,
    serverTime: now.toISOString(),
  };
}

function lifeOf(a: Record<string, number>) {
  const v = (a.l1 + (6 - a.l2) + a.l3) / 3;
  return v >= 3 ? 'night' : 'day';
}

export type ParticipantState = Awaited<ReturnType<typeof buildParticipantState>>;
