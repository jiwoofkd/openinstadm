'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ClientError } from '@/lib/client';

interface Ev { id: string; title: string; venue: string; starts_at: string; ends_at: string; status: string; is_test: boolean; participants: number; purge_after: string | null }
const STATUS: Record<string, string> = { draft: '준비', open: '진행 중', closed: '종료', purged: '데이터 삭제됨' };
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function AdminHome() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [err, setErr] = useState('');
  const now = new Date();
  const [f, setF] = useState({ title: `미열 인연연구소 ${now.getMonth() + 1}/${now.getDate()}`, venue: '미열 미아사거리점', startsAt: local(new Date(now.setMinutes(0, 0, 0) + 3600_000)), endsAt: local(new Date(now.getTime() + 4 * 3600_000)), isTest: false, maxPicks: 2, retentionDays: 7 });
  const load = () => api<{ events: Ev[] }>('/api/admin/events').then((r) => setEvents(r.events)).catch((e) => setErr((e as ClientError).message));
  useEffect(() => { void load(); }, []);
  async function create() {
    setErr('');
    try {
      const r = await api<{ id: string }>('/api/admin/events', { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString() });
      window.location.href = `/admin/events/${r.id}`;
    } catch (e) { setErr((e as ClientError).message); }
  }
  return (
    <>
      <div className="admin-top"><b>미열 인연연구소 · 사회자</b>
        <div className="row"><Link href="/admin/poster">QR 포스터</Link>
          <button className="btn xs ghost" style={{ borderColor: '#fff8f0' }} onClick={async () => { await api('/api/admin/logout', {}); window.location.href = '/admin/login'; }}>로그아웃</button></div></div>
      <main className="wrap-wide">
        {err && <div className="err">{err}</div>}
        <div className="card">
          <h2>새 회차 만들기</h2>
          <div className="grid2">
            <div><label>회차 이름</label><input type="text" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
            <div><label>장소</label><input type="text" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></div>
            <div><label>시작</label><input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
            <div><label>종료</label><input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
            <div><label>라운드당 최대 선택 인원</label><input type="number" min={1} max={5} value={f.maxPicks} onChange={(e) => setF({ ...f, maxPicks: +e.target.value })} /></div>
            <div><label>종료 후 보관 기간(일)</label><input type="number" min={0} max={90} value={f.retentionDays} onChange={(e) => setF({ ...f, retentionDays: +e.target.value })} /></div>
          </div>
          <label className="check"><input type="checkbox" checked={f.isTest} onChange={(e) => setF({ ...f, isTest: e.target.checked })} /><span><b>테스트 회차</b> (실제 데이터와 분리, 통계 제외, 보관 최대 1일, 통째 삭제 가능)</span></label>
          <button className="btn" onClick={create}>회차 생성</button>
        </div>
        <div className="card scroll-x">
          <h2>회차 목록</h2>
          <table className="t"><thead><tr><th>회차</th><th>일시</th><th>상태</th><th>참가</th><th>자동 삭제</th></tr></thead>
            <tbody>{events.map((e) => (
              <tr key={e.id}>
                <td>{e.status !== 'purged' ? <Link href={`/admin/events/${e.id}`}>{e.title}</Link> : e.title} {e.is_test && <span className="tag warn">테스트</span>}</td>
                <td>{new Date(e.starts_at).toLocaleString('ko-KR')}</td>
                <td><span className={`tag ${e.status === 'open' ? 'dark' : ''}`}>{STATUS[e.status]}</span></td>
                <td>{e.participants}</td>
                <td>{e.purge_after ? new Date(e.purge_after).toLocaleString('ko-KR') : '-'}</td>
              </tr>))}</tbody></table>
        </div>
      </main>
    </>
  );
}
