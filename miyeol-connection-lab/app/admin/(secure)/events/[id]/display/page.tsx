'use client';
import { use } from 'react';
import { useSync } from '@/lib/use-sync';
import { ROUND_LABEL, ROUNDS } from '@/lib/rules';

/* eslint-disable @typescript-eslint/no-explicit-any */
// 매장 TV/태블릿용 대형 화면. 개인 정보(누가 누구를 선택했는지 등)는 표시하지 않는다.
export default function Display({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data } = useSync<any>(`/api/admin/events/${id}`, { pollMs: 2500 });
  if (!data) return <main className="wrap"><p className="muted">불러오는 중…</p></main>;
  const ev = data.event;
  const walk = data.codes.find((c: any) => c.kind === 'walkin' && c.usable);
  const q = data.questions.find((x: any) => x.status === 'open') || [...data.questions].filter((x: any) => x.closed_at).sort((a: any, b: any) => +new Date(b.closed_at) - +new Date(a.closed_at))[0];
  const openRound = ROUNDS.find((r) => ev[`round_${r}`] === 'open');
  const total = q ? q.a + q.b : 0;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return (
    <main style={{ minHeight: '100dvh', padding: '3vw', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.3fr)', gap: '3vw', alignItems: 'center' }}>
      <section className="letter" style={{ padding: '3vw', textAlign: 'center' }}>
        <div style={{ letterSpacing: '.3em', color: 'var(--rose)', fontSize: '1.1vw' }}>MIYEOL CONNECTION LAB</div>
        <h1 style={{ fontSize: '3.2vw', margin: '1vw 0' }}>미열 인연연구소</h1>
        <p style={{ fontSize: '1.3vw' }}>미열에 방문해야만 알 수 있는 인연.</p>
        {walk ? <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/qr?path=${encodeURIComponent(`/join?code=${walk.code}`)}`} alt="입장 QR" style={{ width: '18vw', height: '18vw', margin: '1vw auto', display: 'block' }} />
          <div style={{ fontSize: '1.2vw' }}>입장 코드</div>
          <div style={{ fontFamily: 'var(--serif)', fontSize: '5vw', letterSpacing: '.3em', color: 'var(--burgundy)' }}>{walk.code}</div>
        </> : <p style={{ fontSize: '1.5vw' }}>{ev.status === 'open' ? '사회자에게 입장 코드를 받아 주세요' : '오늘의 연구가 마무리되었습니다'}</p>}
        <p style={{ fontSize: '1.3vw', marginTop: '1vw' }}>지금 함께하는 연구원 <b>{data.stats.active}</b>명</p>
      </section>
      <section>
        {openRound && <div className="card" style={{ fontSize: '1.6vw', textAlign: 'center' }}><b>{ROUND_LABEL[openRound]} 호감 선택</b> 진행 중 · 휴대폰에서 선택해 주세요 (선택은 비공개)</div>}
        {q ? (
          <div className="card" style={{ padding: '2.5vw' }}>
            <span className={`tag ${q.status === 'open' ? 'dark' : ''}`} style={{ fontSize: '1.1vw' }}>{q.status === 'open' ? '실시간 투표 중' : '투표 결과'}</span>
            <h1 style={{ fontSize: '2.8vw', margin: '1.2vw 0' }}>{q.prompt}</h1>
            {(['a', 'b'] as const).map((k) => (
              <div key={k} style={{ margin: '1.5vw 0' }}>
                <div className="spread" style={{ fontSize: '2vw' }}><span>{k.toUpperCase()}. {k === 'a' ? q.option_a : q.option_b}</span><b>{pct(q[k])}%</b></div>
                <div className={`bar ${k === 'b' ? 'rose' : ''}`} style={{ height: '2.2vw' }}><div style={{ width: `${pct(q[k])}%` }} /></div>
              </div>
            ))}
            <p className="muted" style={{ fontSize: '1.2vw' }}>총 {total}명 참여</p>
          </div>
        ) : <div className="card" style={{ fontSize: '1.8vw', textAlign: 'center' }}>곧 연애 밸런스게임이 시작됩니다</div>}
      </section>
    </main>
  );
}
