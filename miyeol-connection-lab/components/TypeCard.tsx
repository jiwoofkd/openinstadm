export interface TypeLike { code: string; name: string; stamp: string; desc: string; tip: string; life?: string }

export function TypeCard({ type, nickname }: { type: TypeLike; nickname: string }) {
  return (
    <div className="letter" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
      <div className="stamp" aria-hidden>
        <div className="tiny">MIYEOL</div>
        <div className="big">{type.stamp}</div>
        <div className="tiny">{type.code}</div>
      </div>
      <div style={{ flex: 1 }}>
        <div className="muted" style={{ fontSize: '.8rem' }}>{nickname}님의 미열 인연 유형</div>
        <h2 style={{ margin: '2px 0 6px' }}>「{type.name}」</h2>
        {type.life && <span className="tag rose">{type.life === 'night' ? '밤의 미열 · 야행성' : '낮의 미열 · 주행성'}</span>}
        <p style={{ fontSize: '.9rem', margin: '8px 0 4px' }}>{type.desc}</p>
        <p style={{ fontSize: '.85rem', margin: 0, color: 'var(--burgundy)' }}>오늘의 팁 · {type.tip}</p>
      </div>
    </div>
  );
}
