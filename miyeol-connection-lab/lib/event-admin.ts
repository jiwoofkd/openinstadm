import 'server-only';
import { sql } from './db';
import { generateCode } from './crypto';
import { computeStats } from './admin-state';
import { DEFAULT_BALANCE_QUESTIONS } from './defaults';

import type { TransactionSql } from 'postgres';
type Tx = TransactionSql<Record<string, never>>;

export async function createCode(tx: Tx | typeof sql, eventId: string, kind: 'walkin' | 'reservation', expiresAt: Date, maxUses: number | null, label: string | null) {
  for (let i = 0; i < 5; i++) {
    const code = generateCode(6);
    const r = await tx`insert into entry_codes (event_id, code, kind, expires_at, max_uses, label)
      values (${eventId}, ${code}, ${kind}, ${expiresAt}, ${maxUses}, ${label}) on conflict (code) do nothing returning id, code`;
    if (r.length) return r[0] as { id: string; code: string };
  }
  throw new Error('code generation failed');
}

export async function seedQuestions(tx: Tx | typeof sql, eventId: string) {
  let i = 0;
  for (const [prompt, a, b] of DEFAULT_BALANCE_QUESTIONS) {
    await tx`insert into balance_questions (event_id, prompt, option_a, option_b, sort) values (${eventId}, ${prompt}, ${a}, ${b}, ${i++})`;
  }
}

export async function snapshotStats(eventId: string) {
  const ps = await sql`select status, kind, gender, birth_year, purpose, type_code, quiz_done_at from participants where event_id = ${eventId}`;
  const bs = await sql`select voter_id, round, targets, is_none from ballots where event_id = ${eventId}`;
  const qs = await sql`select count(*) filter (where v.choice='a')::int as a, count(*) filter (where v.choice='b')::int as b
    from balance_questions q join balance_votes v on v.question_id = q.id where q.event_id = ${eventId} group by q.id`;
  const [l] = await sql`select count(*)::int as n from letters where event_id = ${eventId}`;
  const [r] = await sql`select count(*)::int as n from reports where event_id = ${eventId}`;
  return computeStats(ps as never, bs as never, qs as never, l.n, r.n);
}
