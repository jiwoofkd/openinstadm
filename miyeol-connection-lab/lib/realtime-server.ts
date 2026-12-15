import 'server-only';
import { sql } from './db';
import { env } from './env';

/**
 * 회차 데이터가 바뀌면 version 을 올리고 Supabase Realtime Broadcast 로 "바뀜" 신호만 보낸다.
 * 신호에는 개인 데이터가 전혀 없고, 각 클라이언트는 자신의 권한으로 /api/p/state 를 다시 불러온다.
 * Supabase 미설정 시에도 클라이언트 폴링으로 동작한다.
 */
export async function bump(eventId: string) {
  const [r] = await sql<{ version: string }[]>`
    update events set version = version + 1, updated_at = now() where id = ${eventId} returning version`;
  const v = Number(r?.version ?? 0);
  void broadcast(eventId, v);
  return v;
}

async function broadcast(eventId: string, version: number) {
  if (!env.supabaseUrl || !env.supabaseServiceKey) return;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    await fetch(`${env.supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseServiceKey,
        Authorization: `Bearer ${env.supabaseServiceKey}`,
      },
      body: JSON.stringify({ messages: [{ topic: `mcl-event-${eventId}`, event: 'bump', payload: { v: version } }] }),
    });
    clearTimeout(t);
  } catch {
    // 폴링이 백업하므로 실패해도 무시
  }
}
