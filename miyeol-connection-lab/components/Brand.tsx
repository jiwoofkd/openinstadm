export function Brand({ small }: { small?: boolean }) {
  return (
    <div className="brand" style={small ? { padding: '14px 0 0' } : undefined}>
      <div className="en">MIYEOL CONNECTION LAB</div>
      <div className="ko" style={small ? { fontSize: '1.35rem' } : undefined}>미열 인연연구소</div>
      {!small && <div className="slogan">미열에 방문해야만 알 수 있는 인연.</div>}
    </div>
  );
}
