'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { api, ClientError } from './client';

let supa: SupabaseClient | null | undefined;
function supabase() {
  if (supa !== undefined) return supa;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  supa = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return supa;
}

/**
 * 서버 상태를 동기화한다.
 * - Supabase Realtime broadcast 신호를 받으면 즉시 다시 불러옴 (신호에는 개인 데이터가 없음)
 * - Realtime 이 없거나 끊기면 폴링으로 백업
 * - 온라인 복귀/앱 전환 시 즉시 다시 불러옴 → 재접속 시 상태 복구
 */
export function useSync<T extends { event?: { id: string; version: number } }>(url: string, opts?: { pollMs?: number }) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [online, setOnline] = useState(true);
  const [rtConnected, setRtConnected] = useState(false);
  const versionRef = useRef(0);
  const inflight = useRef(false);
  const eventId = data?.event?.id;

  const refresh = useCallback(async (force = false) => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const sep = url.includes('?') ? '&' : '?';
      const r = await api<T & { unchanged?: boolean }>(`${url}${sep}v=${force ? 0 : versionRef.current}`);
      setOnline(true);
      setError(null);
      if (!r.unchanged) {
        versionRef.current = r.event?.version ?? 0;
        setData(r);
      }
    } catch (e) {
      const ce = e as ClientError;
      if (ce.code === 'offline') setOnline(false);
      else setError(ce);
    } finally {
      inflight.current = false;
    }
  }, [url]);

  useEffect(() => { void refresh(true); }, [refresh]);

  useEffect(() => {
    const base = opts?.pollMs ?? 4000;
    const ms = rtConnected ? Math.max(base * 4, 15000) : base;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, ms);
    const onOnline = () => { setOnline(true); void refresh(true); };
    const onOffline = () => setOnline(false);
    const onVis = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refresh, rtConnected, opts?.pollMs]);

  useEffect(() => {
    const s = supabase();
    if (!s || !eventId) return;
    const ch = s.channel(`mcl-event-${eventId}`)
      .on('broadcast', { event: 'bump' }, (m) => {
        const v = Number((m.payload as { v?: number })?.v || 0);
        if (v > versionRef.current) void refresh();
      })
      .subscribe((status) => setRtConnected(status === 'SUBSCRIBED'));
    return () => { void s.removeChannel(ch); setRtConnected(false); };
  }, [eventId, refresh]);

  return { data, error, online, rtConnected, refresh, setData };
}
