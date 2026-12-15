'use client';

// 매장용 A4 QR 포스터. QR 은 /join (코드 입력 화면)으로 연결되며 입장 코드는 포함하지 않는다.
// → 포스터 사진이 외부에 돌아도 매장 안에서 받은 코드 없이는 참여 불가.
export default function Poster() {
  return (
    <main>
      <div className="no-print wrap"><button className="btn" onClick={() => window.print()}>A4 인쇄</button>
        <p className="muted">인쇄 설정: A4 세로, 배경 그래픽 켜기, 여백 없음 권장.</p></div>
      <div style={{ width: '210mm', minHeight: '296mm', margin: '0 auto', background: '#fbf6ec', padding: '18mm 16mm', boxSizing: 'border-box', position: 'relative', overflow: 'hidden', border: '1px solid #e2d3c1' }}>
        <div style={{ position: 'absolute', inset: '8mm', border: '2px dashed #b97a7b', borderRadius: 6, pointerEvents: 'none' }} />
        <div style={{ textAlign: 'center' }}>
          <div style={{ letterSpacing: '.45em', color: '#b97a7b', fontSize: 13, marginTop: 6 }}>MIYEOL CONNECTION LAB</div>
          <h1 style={{ fontSize: 54, margin: '10mm 0 4mm', color: '#6b1d2a' }}>미열 인연연구소</h1>
          <p style={{ fontFamily: 'var(--serif)', fontSize: 22, color: '#3a2a28' }}>미열에 방문해야만 알 수 있는 인연.</p>
          <div style={{ display: 'inline-block', margin: '10mm 0 6mm', padding: 14, background: '#fff', border: '2px solid #6b1d2a', borderRadius: 12 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/api/qr?path=/join" alt="참여 QR" style={{ width: '78mm', height: '78mm', display: 'block' }} />
          </div>
          <p style={{ fontSize: 20, fontFamily: 'var(--serif)', color: '#6b1d2a', margin: 0 }}>QR을 찍고, 매장 안에서 안내하는<br /><b>오늘의 입장 코드</b>를 입력하세요</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '5mm', marginTop: '12mm', fontSize: 14, textAlign: 'center' }}>
          {[['01', '연애관 검사', '나만의 인연 유형 카드'], ['02', '비밀 우체국', '익명 편지와 밸런스게임'], ['03', '상호 호감', '서로 동의할 때만 연락처 교환']].map(([n, a, b]) => (
            <div key={n} style={{ border: '1px solid #e2d3c1', borderRadius: 10, padding: '5mm 3mm', background: '#fffdf8' }}>
              <div style={{ color: '#b97a7b', fontFamily: 'var(--serif)', fontSize: 22 }}>{n}</div><b style={{ color: '#6b1d2a' }}>{a}</b><div style={{ color: '#7d6a63' }}>{b}</div></div>
          ))}
        </div>
        <p style={{ textAlign: 'center', fontSize: 12, color: '#7d6a63', marginTop: '10mm' }}>성인(연 나이 19세 이상)만 참여 가능 · 호감 선택은 다른 참가자에게 공개되지 않습니다 · 회차 종료 후 개인정보 자동 삭제<br />미열 미아사거리점</p>
      </div>
    </main>
  );
}
