'use client';
import { use } from 'react';
import { useSync } from '@/lib/use-sync';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function PrintCodes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data } = useSync<any>(`/api/admin/events/${id}`, { pollMs: 60000 });
  if (!data) return <p>불러오는 중…</p>;
  const codes = data.codes.filter((c: any) => c.kind === 'reservation' && c.usable);
  return (
    <main style={{ padding: 16 }}>
      <div className="no-print row" style={{ marginBottom: 12 }}><button className="btn sm" onClick={() => window.print()}>인쇄</button><span className="muted">사용 가능한 예약 코드 {codes.length}개 · 체크인 시 신분증 확인 후 1장씩 전달</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
        {codes.map((c: any) => (
          <div key={c.id} className="letter" style={{ textAlign: 'center', breakInside: 'avoid', padding: 14 }}>
            <div style={{ fontSize: 10, letterSpacing: '.25em', color: 'var(--rose)' }}>MIYEOL CONNECTION LAB</div>
            <div style={{ fontFamily: 'var(--serif)', color: 'var(--burgundy)' }}>{data.event.title}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/qr?path=${encodeURIComponent(`/join?code=${c.code}`)}`} alt="" width={110} height={110} style={{ display: 'block', margin: '6px auto' }} />
            <div style={{ fontFamily: 'var(--serif)', fontSize: 22, letterSpacing: '.25em' }}>{c.code}</div>
            <div style={{ fontSize: 10 }} className="muted">사전 예약 1회용 · {c.label}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
