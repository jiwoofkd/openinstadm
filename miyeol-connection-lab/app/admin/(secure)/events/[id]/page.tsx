'use client';
import { use, useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { api, ClientError } from '@/lib/client';
import { useSync } from '@/lib/use-sync';
import { QUIZ, LIKERT } from '@/lib/quiz';
import { GENDER_LABEL, KIND_LABEL, PREF_GENDER_LABEL, PURPOSE_LABEL, ROUND_LABEL, ROUNDS, type Round } from '@/lib/rules';

/* eslint-disable @typescript-eslint/no-explicit-any */
type A = any;
type Tab = 'live' | 'hearts' | 'graph' | 'game' | 'mission' | 'post' | 'safety' | 'codes' | 'settings' | 'stats';
const TABS: [Tab, string][] = [['live', '실시간 현황'], ['hearts', '호감 선택'], ['graph', '관계도'], ['game', '밸런스게임'], ['mission', '대화 미션'], ['post', '우체국'], ['safety', '신고·차단'], ['codes', '입장 코드'], ['settings', '회차 설정'], ['stats', '통계']];
const t = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-');
const local = (s: string | Date) => { const d = new Date(s); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

export default function Dashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, online, refresh } = useSync<A>(`/api/admin/events/${id}`, { pollMs: 3000 });
  const [tab, setTab] = useState<Tab>('live');
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const x = setTimeout(() => setToast(''), 2800); return () => clearTimeout(x); }, [toast]);

  async function act(body: Record<string, unknown>, ok?: string, confirmMsg?: string) {
    if (confirmMsg && !window.confirm(confirmMsg)) return null;
    try { const r = await api<A>(`/api/admin/events/${id}/action`, body); if (ok) setToast(ok); await refresh(true); return r; }
    catch (e) { setToast((e as ClientError).message); return null; }
  }

  if (error?.status === 401) { if (typeof window !== 'undefined') window.location.href = '/admin/login'; return null; }
  if (error && !data) return <main className="wrap"><div className="err">{error.message}</div><Link href="/admin">목록으로</Link></main>;
  if (!data) return <main className="wrap"><p className="muted">불러오는 중…</p></main>;
  const ev = data.event;
  const P: A[] = data.participants;
  const nameOf = (pid: string | null) => P.find((p) => p.id === pid)?.nickname ?? '(알 수 없음)';
  const ctx = { data, ev, P, nameOf, act, setDetail, id };

  return (
    <>
      {!online && <div className="offline">연결이 끊겼어요. 다시 연결되면 자동으로 불러옵니다.</div>}
      <div className="admin-top">
        <div><Link href="/admin">← 회차 목록</Link> · <b>{ev.title}</b> {ev.is_test && <span className="tag warn">테스트</span>}</div>
        <div className="row"><span className="tag">{({ draft: '준비', open: '진행 중', closed: '종료' } as A)[ev.status]}</span>
          <Link href={`/admin/events/${id}/display`} target="_blank">대형 화면</Link></div>
      </div>
      <main className="wrap-wide">
        <div className="admin-tabs no-print">{TABS.map(([k, l]) => <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}
          {k === 'safety' && data.reports.filter((r: A) => r.status === 'open').length > 0 && <span className="tag warn" style={{ marginLeft: 4 }}>{data.reports.filter((r: A) => r.status === 'open').length}</span>}</button>)}</div>
        {tab === 'live' && <Live {...ctx} />}
        {tab === 'hearts' && <Hearts {...ctx} />}
        {tab === 'graph' && <Graph {...ctx} />}
        {tab === 'game' && <Game {...ctx} />}
        {tab === 'mission' && <Missions {...ctx} />}
        {tab === 'post' && <Post {...ctx} />}
        {tab === 'safety' && <Safety {...ctx} />}
        {tab === 'codes' && <Codes {...ctx} />}
        {tab === 'settings' && <Settings {...ctx} />}
        {tab === 'stats' && <Stats {...ctx} />}
      </main>
      {detail && <PersonDetail {...ctx} pid={detail} close={() => setDetail(null)} />}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

type Ctx = { data: A; ev: A; P: A[]; nameOf: (id: string | null) => string; act: (b: Record<string, unknown>, ok?: string, c?: string) => Promise<A>; setDetail: (id: string | null) => void; id: string };

function Live({ data, ev, P, act, setDetail }: Ctx) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [st, setSt] = useState('');
  const openRound = ROUNDS.find((r) => ev[`round_${r}`] === 'open');
  const nonResp = new Set(openRound ? data.rounds[openRound].nonResponders : []);
  const list = P.filter((p) => (!q || p.nickname.includes(q)) && (!kind || p.kind === kind) && (!st || p.status === st));
  const s = data.stats;
  return (
    <>
      <div className="kpis">
        <div className="kpi"><div className="n">{s.active}</div><div className="l">참여 중</div></div>
        <div className="kpi"><div className="n">{P.filter((p) => p.online).length}</div><div className="l">접속 중(90초 내)</div></div>
        <div className="kpi"><div className="n">{s.byKind.reservation || 0} / {s.byKind.walkin || 0}</div><div className="l">예약 / 워크인</div></div>
        <div className="kpi"><div className="n">{s.left}</div><div className="l">퇴장</div></div>
        <div className="kpi"><div className="n">{s.quizDone}</div><div className="l">검사 완료</div></div>
        <div className="kpi"><div className="n">{openRound ? nonResp.size : '-'}</div><div className="l">{openRound ? `${ROUND_LABEL[openRound]} 미응답` : '진행 중 라운드 없음'}</div></div>
      </div>
      <div className="card">
        <div className="row wrap">
          <input type="text" placeholder="닉네임 검색" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 220 }} />
          <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ maxWidth: 140 }}><option value="">전체 유형</option><option value="reservation">예약</option><option value="walkin">워크인</option></select>
          <select value={st} onChange={(e) => setSt(e.target.value)} style={{ maxWidth: 140 }}><option value="">전체 상태</option><option value="active">참여 중</option><option value="left">퇴장</option><option value="banned">차단됨</option><option value="withdrawn">철회</option></select>
          <span className="muted">{list.length}명</span>
        </div>
        <div className="scroll-x" style={{ marginTop: 10 }}>
          <table className="t"><thead><tr><th>닉네임</th><th>구분</th><th>상태</th><th>성별/나이</th><th>유형</th><th>목적</th>{openRound && <th>{ROUND_LABEL[openRound]}</th>}<th>신분증</th><th>관리</th></tr></thead>
            <tbody>{list.map((p) => (
              <tr key={p.id}>
                <td><span className={p.online ? 'online' : 'offline-dot'} />{p.status === 'withdrawn' ? <span className="muted">{p.nickname}</span> : <a href="#" onClick={(e) => { e.preventDefault(); setDetail(p.id); }}>{p.nickname}</a>}</td>
                <td><span className={`tag ${p.kind === 'reservation' ? 'dark' : ''}`}>{KIND_LABEL[p.kind]}</span></td>
                <td>{({ active: '참여 중', left: '퇴장', banned: '차단', withdrawn: '철회' } as A)[p.status]}</td>
                <td>{p.gender ? GENDER_LABEL[p.gender] : '-'} / {p.age ?? '-'}</td>
                <td>{p.type?.name ?? <span className="tag warn">검사 전</span>}</td>
                <td>{p.purpose ? PURPOSE_LABEL[p.purpose] : '-'}</td>
                {openRound && <td>{p.status !== 'active' ? '-' : nonResp.has(p.id) ? <span className="tag warn">미응답</span> : <span className="tag ok">완료</span>}</td>}
                <td>{p.status !== 'withdrawn' && <input type="checkbox" checked={p.id_checked} onChange={(e) => act({ type: 'participant_update', id: p.id, idChecked: e.target.checked }, e.target.checked ? '신분증 확인 완료' : '확인 해제')} aria-label="신분증 확인" />}</td>
                <td className="row">
                  {p.status === 'active' && <button className="btn soft xs" onClick={() => act({ type: 'participant_update', id: p.id, status: 'left' }, '퇴장 처리')}>퇴장</button>}
                  {p.status === 'left' && <button className="btn soft xs" onClick={() => act({ type: 'participant_update', id: p.id, status: 'active' }, '복귀 처리')}>복귀</button>}
                  {(p.status === 'active' || p.status === 'left') && <button className="btn danger xs" onClick={() => act({ type: 'participant_update', id: p.id, status: 'banned' }, '참여 제한 처리', `${p.nickname}님의 참여를 제한할까요? 해당 기기 접속이 끊기고 매칭에서 제외됩니다.`)}>제한</button>}
                </td>
              </tr>))}</tbody></table>
        </div>
      </div>
    </>
  );
}

function RoundControl({ ev, act, r }: { ev: A; act: Ctx['act']; r: Round }) {
  const s = ev[`round_${r}`];
  return (
    <div className="row wrap" style={{ margin: '6px 0' }}>
      <b style={{ width: 70 }}>{ROUND_LABEL[r]}</b>
      <span className={`tag ${s === 'open' ? 'dark' : s === 'closed' ? '' : 'warn'}`}>{s === 'open' ? '진행 중' : s === 'closed' ? '마감' : '대기'}</span>
      {s !== 'open' && <button className="btn xs" disabled={ev.status !== 'open'} onClick={() => act({ type: 'round', round: r, state: 'open' }, `${ROUND_LABEL[r]} 선택 시작`)}>{s === 'closed' ? '다시 열기' : '시작'}</button>}
      {s === 'open' && <button className="btn danger xs" onClick={() => act({ type: 'round', round: r, state: 'closed' }, `${ROUND_LABEL[r]} 선택 마감`, `${ROUND_LABEL[r]} 호감 선택을 마감할까요?`)}>마감</button>}
      {s !== 'pending' && <button className="btn soft xs" onClick={() => act({ type: 'round', round: r, state: 'pending' }, '대기로 되돌림', '대기 상태로 되돌릴까요? (선택 내역은 유지됩니다)')}>대기로</button>}
    </div>
  );
}

function Hearts({ data, ev, P, nameOf, act }: Ctx) {
  const [r, setR] = useState<Round>((ROUNDS.find((x) => ev[`round_${x}`] === 'open') as Round) || 'first');
  const [at, setAt] = useState(ev.results_reveal_at ? local(ev.results_reveal_at) : local(new Date(Date.now() + 10 * 60000)));
  const rd = data.rounds[r];
  const revealed = ev.round_final === 'closed' && ev.results_reveal_at && new Date(ev.results_reveal_at) <= new Date();
  return (
    <>
      <div className="card">
        <h2>라운드 제어</h2>
        {ROUNDS.map((x) => <RoundControl key={x} ev={ev} act={act} r={x} />)}
        <hr />
        <h3>결과 공개</h3>
        <p className="muted" style={{ fontSize: '.88rem' }}>최종 라운드가 <b>마감</b>되고 공개 시각이 지나야 참가자에게 상호 호감 결과가 보입니다. 현재: {ev.results_reveal_at ? `${t(ev.results_reveal_at)} 공개 ${revealed ? '(공개됨)' : '(예약)'}` : '미설정'}</p>
        <div className="row wrap">
          <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ maxWidth: 240 }} />
          <button className="btn sm" onClick={() => act({ type: 'reveal', at: new Date(at).toISOString() }, '공개 시각 저장')}>예약</button>
          <button className="btn sm" disabled={ev.round_final !== 'closed'} onClick={() => act({ type: 'reveal', at: new Date().toISOString() }, '결과를 공개했어요', '지금 결과를 공개할까요?')}>지금 공개</button>
          <button className="btn soft sm" onClick={() => act({ type: 'reveal', at: null }, '공개 취소')}>공개 취소</button>
        </div>
      </div>
      <div className="chips" style={{ margin: '10px 0' }}>{ROUNDS.map((x) => <button key={x} className={`chip ${r === x ? 'on' : ''}`} onClick={() => setR(x)}>{ROUND_LABEL[x]}</button>)}</div>
      <div className="kpis">
        <div className="kpi"><div className="n">{rd.ballots.length}</div><div className="l">제출</div></div>
        <div className="kpi"><div className="n">{rd.ballots.filter((b: A) => b.is_none).length}</div><div className="l">선택하지 않음</div></div>
        <div className="kpi"><div className="n">{rd.mutual.length}</div><div className="l">상호 호감 쌍</div></div>
        <div className="kpi"><div className="n">{rd.nonResponders.length}</div><div className="l">미응답(참여 중)</div></div>
      </div>
      <div className="card">
        <h3>상호 호감 (자동 계산)</h3>
        {rd.mutual.length === 0 ? <p className="muted">없음</p> : rd.mutual.map(([a, b]: string[]) => <span key={a + b} className="tag dark" style={{ margin: 3 }}>{nameOf(a)} ♥ {nameOf(b)}</span>)}
        <h3 style={{ marginTop: 14 }}>미응답자</h3>
        {rd.nonResponders.length === 0 ? <p className="muted">없음</p> : rd.nonResponders.map((x: string) => <span key={x} className="tag warn" style={{ margin: 3 }}>{nameOf(x)}</span>)}
      </div>
      <div className="card scroll-x">
        <h3>{ROUND_LABEL[r]} 선택 내역</h3>
        <table className="t"><thead><tr><th>선택한 사람</th><th>선택 대상</th><th>저장 시각</th></tr></thead>
          <tbody>{rd.ballots.map((b: A) => (
            <tr key={b.voter_id}><td>{nameOf(b.voter_id)}</td><td>{b.is_none ? <span className="muted">선택하지 않음</span> : b.targets.map((x: string) => {
              const mutual = rd.mutual.some((m: string[]) => m.includes(x) && m.includes(b.voter_id));
              return <span key={x} className={`tag ${mutual ? 'dark' : ''}`}>{nameOf(x)}</span>;
            })}</td><td>{t(b.updated_at)}</td></tr>))}</tbody></table>
      </div>
      <div className="card scroll-x">
        <h3>시간대별 호감 변화 기록 (최근 500건)</h3>
        <table className="t"><thead><tr><th>시각</th><th>라운드</th><th>참가자</th><th>선택</th></tr></thead>
          <tbody>{data.history.map((h: A) => (
            <tr key={h.id}><td>{t(h.created_at)}</td><td>{ROUND_LABEL[h.round]}</td><td>{nameOf(h.voter_id)}</td><td>{h.is_none ? '선택하지 않음' : h.targets.map(nameOf).join(', ')}</td></tr>))}</tbody></table>
        {P.length === 0 && <p className="muted">기록 없음</p>}
      </div>
    </>
  );
}

function Graph({ data, P }: Ctx) {
  const [r, setR] = useState<Round>('first');
  const nodes = P.filter((p) => p.status === 'active' || p.status === 'left');
  const W = 720, H = 720, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 80;
  const pos = new Map(nodes.map((p, i) => [p.id, { x: cx + R * Math.cos((2 * Math.PI * i) / Math.max(1, nodes.length) - Math.PI / 2), y: cy + R * Math.sin((2 * Math.PI * i) / Math.max(1, nodes.length) - Math.PI / 2) }]));
  const rd = data.rounds[r];
  const mutualKey = new Set(rd.mutual.map(([a, b]: string[]) => `${a}|${b}`));
  const edges: { a: string; b: string; mutual: boolean }[] = [];
  for (const b of rd.ballots) for (const x of b.targets) {
    if (!pos.has(b.voter_id) || !pos.has(x)) continue;
    const m = mutualKey.has(`${b.voter_id}|${x}`) || mutualKey.has(`${x}|${b.voter_id}`);
    if (m && b.voter_id > x) continue; // 상호는 한 번만 그림
    edges.push({ a: b.voter_id, b: x, mutual: m });
  }
  const received = (id: string) => rd.ballots.filter((b: A) => b.targets.includes(id)).length;
  return (
    <div className="card">
      <div className="spread"><h2>호감 관계도</h2>
        <div className="chips">{ROUNDS.map((x) => <button key={x} className={`chip ${r === x ? 'on' : ''}`} onClick={() => setR(x)}>{ROUND_LABEL[x]}</button>)}</div></div>
      <p className="muted" style={{ fontSize: '.85rem' }}>굵은 버건디 선 = 상호 호감, 얇은 화살표 = 한쪽 호감. 원 크기 = 받은 호감 수. <b>참가자 화면에는 절대 노출하지 마세요.</b></p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 'min(720px, 70vh)', display: 'block', margin: '0 auto', background: '#fffdf8', borderRadius: 12 }} role="img" aria-label="호감 관계도">
        <defs><marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#b97a7b" /></marker></defs>
        {edges.map((e, i) => {
          const A = pos.get(e.a)!, B = pos.get(e.b)!;
          const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
          const off = 26;
          return <line key={i} x1={A.x + (dx / len) * off} y1={A.y + (dy / len) * off} x2={B.x - (dx / len) * off} y2={B.y - (dy / len) * off}
            stroke={e.mutual ? '#6b1d2a' : '#b97a7b'} strokeWidth={e.mutual ? 4 : 1.5} opacity={e.mutual ? 0.95 : 0.7} markerEnd={e.mutual ? undefined : 'url(#arr)'} />;
        })}
        {nodes.map((p) => {
          const o = pos.get(p.id)!; const n = received(p.id);
          return <g key={p.id}><circle cx={o.x} cy={o.y} r={16 + Math.min(n, 8) * 2} fill={p.status === 'left' ? '#ddd' : '#f1e7d6'} stroke="#6b1d2a" strokeWidth={1.5} />
            <text x={o.x} y={o.y + 4} textAnchor="middle" fontSize="11" fill="#3a2a28">{p.nickname.slice(0, 5)}</text>
            <text x={o.x} y={o.y + 38 + Math.min(n, 8) * 2} textAnchor="middle" fontSize="10" fill="#7d6a63">♥{n}</text></g>;
        })}
      </svg>
    </div>
  );
}

function Game({ data, act, id }: Ctx) {
  const [f, setF] = useState({ prompt: '', a: '', b: '' });
  const [edit, setEdit] = useState<A>(null);
  return (
    <>
      <div className="card">
        <div className="spread"><h2>밸런스게임</h2><Link className="btn sm" href={`/admin/events/${id}/display`} target="_blank">대형 화면 열기</Link></div>
        <p className="muted" style={{ fontSize: '.85rem' }}>질문을 &lsquo;시작&rsquo;하면 참가자 화면에 즉시 표시되고 실시간 집계됩니다. 한 번에 하나만 진행돼요.</p>
        <div className="scroll-x"><table className="t"><thead><tr><th>질문</th><th>A</th><th>B</th><th>상태</th><th>제어</th></tr></thead>
          <tbody>{data.questions.map((q: A) => (
            <tr key={q.id}>
              <td>{edit?.id === q.id ? <input type="text" value={edit.prompt} onChange={(e) => setEdit({ ...edit, prompt: e.target.value })} /> : q.prompt}</td>
              <td>{edit?.id === q.id ? <input type="text" value={edit.a} onChange={(e) => setEdit({ ...edit, a: e.target.value })} /> : <>{q.option_a} <b>({q.a})</b></>}</td>
              <td>{edit?.id === q.id ? <input type="text" value={edit.b} onChange={(e) => setEdit({ ...edit, b: e.target.value })} /> : <>{q.option_b} <b>({q.b})</b></>}</td>
              <td><span className={`tag ${q.status === 'open' ? 'dark' : q.status === 'closed' ? '' : 'warn'}`}>{({ ready: '대기', open: '진행 중', closed: '종료' } as A)[q.status]}</span></td>
              <td className="row wrap">
                {edit?.id === q.id ? <><button className="btn xs" onClick={async () => { await act({ type: 'question_update', id: q.id, prompt: edit.prompt, a: edit.a, b: edit.b }, '수정됨'); setEdit(null); }}>저장</button><button className="btn soft xs" onClick={() => setEdit(null)}>취소</button></> : <>
                  {q.status !== 'open' && <button className="btn xs" onClick={() => act({ type: 'question_open', id: q.id }, '게임 시작')}>시작</button>}
                  {q.status === 'open' && <button className="btn danger xs" onClick={() => act({ type: 'question_close', id: q.id }, '게임 종료')}>종료</button>}
                  <button className="btn soft xs" onClick={() => setEdit({ id: q.id, prompt: q.prompt, a: q.option_a, b: q.option_b })}>수정</button>
                  {q.status !== 'ready' && <button className="btn soft xs" onClick={() => act({ type: 'question_reset', id: q.id }, '초기화', '투표 결과를 지우고 대기로 되돌릴까요?')}>초기화</button>}
                  <button className="btn soft xs" onClick={() => act({ type: 'question_delete', id: q.id }, '삭제', '질문을 삭제할까요?')}>삭제</button></>}
              </td>
            </tr>))}</tbody></table></div>
      </div>
      <div className="card">
        <h3>질문 추가</h3>
        <input type="text" placeholder="질문" value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} maxLength={120} />
        <div className="grid2" style={{ marginTop: 8 }}><input type="text" placeholder="선택지 A" value={f.a} onChange={(e) => setF({ ...f, a: e.target.value })} maxLength={60} /><input type="text" placeholder="선택지 B" value={f.b} onChange={(e) => setF({ ...f, b: e.target.value })} maxLength={60} /></div>
        <div style={{ height: 8 }} />
        <button className="btn sm" disabled={!f.prompt || !f.a || !f.b} onClick={async () => { if (await act({ type: 'question_create', ...f }, '추가됨')) setF({ prompt: '', a: '', b: '' }); }}>추가</button>
      </div>
    </>
  );
}

function Missions({ data, P, nameOf, act }: Ctx) {
  const [sel, setSel] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const act_ = P.filter((p) => p.status === 'active' || p.status === 'left');
  return (
    <>
      <div className="card">
        <h2>대화 미션 전송</h2>
        <div className="row wrap"><button className="btn sm" onClick={() => act({ type: 'mission_random' }, '맞춤 미션을 보냈어요', '참여 중인 모든 참가자에게 추천 상대 기반 랜덤 미션을 1개씩 보낼까요?')}>전체 맞춤 미션 자동 전송</button>
          <button className="btn soft sm" onClick={() => setSel(act_.filter((p) => p.status === 'active').map((p) => p.id))}>참여 중 전체 선택</button>
          <button className="btn soft sm" onClick={() => setSel([])}>선택 해제</button></div>
        <div className="chips" style={{ margin: '10px 0' }}>{act_.map((p) => <button key={p.id} className={`chip ${sel.includes(p.id) ? 'on' : ''}`} onClick={() => setSel(sel.includes(p.id) ? sel.filter((x) => x !== p.id) : [...sel, p.id])}>{p.nickname}</button>)}</div>
        <textarea placeholder="미션 내용 (예: 옆 테이블 분과 오늘의 술 추천 주고받기)" value={body} maxLength={200} onChange={(e) => setBody(e.target.value)} />
        <button className="btn" disabled={!sel.length || !body.trim()} onClick={async () => { if (await act({ type: 'mission_send', participantIds: sel, body }, `${sel.length}명에게 보냄`)) setBody(''); }}>선택한 {sel.length}명에게 보내기</button>
      </div>
      <div className="card scroll-x"><h3>보낸 미션</h3>
        <table className="t"><thead><tr><th>참가자</th><th>미션</th><th>완료</th><th>보낸 시각</th><th></th></tr></thead>
          <tbody>{data.missions.map((m: A) => <tr key={m.id}><td>{nameOf(m.participant_id)}</td><td>{m.body}</td><td>{m.done_at ? <span className="tag ok">완료</span> : '-'}</td><td>{t(m.created_at)}</td><td><button className="btn soft xs" onClick={() => act({ type: 'mission_delete', id: m.id }, '삭제')}>삭제</button></td></tr>)}</tbody></table></div>
    </>
  );
}

function Post({ data, ev, nameOf, act }: Ctx) {
  return (
    <div className="card scroll-x">
      <div className="spread"><h2>비밀 우체국 ({data.letters.length}통)</h2><span className="tag">{ev.letters_enabled ? `열림 · 1인 ${ev.letter_limit}통` : '닫힘'}</span></div>
      <p className="muted" style={{ fontSize: '.85rem' }}>부적절한 편지는 &lsquo;숨김&rsquo;으로 수신자 화면에서 감출 수 있습니다. 우체국 열기/닫기는 회차 설정에서.</p>
      <table className="t"><thead><tr><th>보낸 사람</th><th>받는 사람</th><th>내용</th><th>익명</th><th>읽음</th><th>시각</th><th></th></tr></thead>
        <tbody>{data.letters.map((l: A) => (
          <tr key={l.id} style={{ opacity: l.hidden ? 0.5 : 1 }}><td>{nameOf(l.sender_id)}</td><td>{nameOf(l.recipient_id)}</td><td style={{ maxWidth: 380 }}>{l.body}</td><td>{l.anonymous ? '익명' : '실명'}</td><td>{l.read_at ? '읽음' : '-'}</td><td>{t(l.created_at)}</td>
            <td><button className="btn soft xs" onClick={() => act({ type: 'letter_hide', id: l.id, hidden: !l.hidden }, l.hidden ? '다시 표시' : '숨김 처리')}>{l.hidden ? '표시' : '숨김'}</button></td></tr>))}</tbody></table>
    </div>
  );
}

function Safety({ data, nameOf, act, setDetail }: Ctx) {
  const [note, setNote] = useState<Record<string, string>>({});
  const REASON: A = { harassment: '불쾌한 언행', inappropriate: '부적절한 내용', fake: '허위 정보', minor: '미성년자 의심', other: '기타' };
  return (
    <>
      <div className="card scroll-x">
        <h2>신고</h2>
        <table className="t"><thead><tr><th>시각</th><th>신고자</th><th>대상</th><th>사유</th><th>내용</th><th>상태</th><th>처리</th></tr></thead>
          <tbody>{data.reports.map((r: A) => (
            <tr key={r.id}><td>{t(r.created_at)}</td><td>{r.reporter_id ? nameOf(r.reporter_id) : '-'}</td>
              <td>{r.target_id ? <a href="#" onClick={(e) => { e.preventDefault(); setDetail(r.target_id); }}>{nameOf(r.target_id)}</a> : '운영 전반'}</td>
              <td>{REASON[r.reason]}</td><td style={{ maxWidth: 300 }}>{r.detail}</td>
              <td><span className={`tag ${r.status === 'open' ? 'warn' : 'ok'}`}>{({ open: '접수', resolved: '처리 완료', dismissed: '기각' } as A)[r.status]}</span>{r.admin_note && <div className="muted">{r.admin_note}</div>}</td>
              <td><input type="text" placeholder="메모" value={note[r.id] ?? ''} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} style={{ minWidth: 120 }} />
                <div className="row" style={{ marginTop: 4 }}><button className="btn xs" onClick={() => act({ type: 'report_update', id: r.id, status: 'resolved', note: note[r.id] || null }, '처리 완료')}>처리</button>
                  <button className="btn soft xs" onClick={() => act({ type: 'report_update', id: r.id, status: 'dismissed', note: note[r.id] || null }, '기각')}>기각</button></div></td></tr>))}</tbody></table>
        {data.reports.length === 0 && <p className="muted">접수된 신고가 없습니다.</p>}
      </div>
      <div className="card scroll-x"><h3>참가자 간 차단</h3>
        <table className="t"><thead><tr><th>차단한 사람</th><th>차단된 사람</th><th>시각</th></tr></thead>
          <tbody>{data.blocks.map((b: A, i: number) => <tr key={i}><td>{nameOf(b.blocker_id)}</td><td>{nameOf(b.blocked_id)}</td><td>{t(b.created_at)}</td></tr>)}</tbody></table>
        {data.blocks.length === 0 && <p className="muted">없음</p>}
        <p className="muted" style={{ fontSize: '.85rem' }}>특정 참가자의 참여를 막으려면 실시간 현황에서 &lsquo;제한&rsquo;을 누르세요.</p></div>
    </>
  );
}

function Codes({ data, ev, act, id }: Ctx) {
  const [ttl, setTtl] = useState(240);
  const [n, setN] = useState(10);
  const [label, setLabel] = useState('예약');
  const walk = data.codes.find((c: A) => c.kind === 'walkin' && c.usable);
  return (
    <>
      <div className="card">
        <h2>현장(워크인) 입장 코드</h2>
        {walk ? (
          <div className="row wrap" style={{ alignItems: 'center', gap: 20 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/qr?path=${encodeURIComponent(`/join?code=${walk.code}`)}`} alt="입장 QR" width={160} height={160} />
            <div><div style={{ fontFamily: 'var(--serif)', fontSize: '2.4rem', letterSpacing: '.3em', color: 'var(--burgundy)' }}>{walk.code}</div>
              <div className="muted">사용 {walk.use_count}회 · {t(walk.expires_at)} 만료</div>
              <div className="row" style={{ marginTop: 8 }}><Link className="btn sm" href={`/admin/events/${id}/display`} target="_blank">대형 화면</Link>
                <button className="btn danger sm" onClick={() => act({ type: 'code_revoke', id: walk.id }, '코드를 중지했어요', '이 코드를 중지할까요? 이미 입장한 참가자는 영향이 없습니다.')}>코드 중지</button></div></div>
          </div>
        ) : <p className="muted">사용 가능한 현장 코드가 없습니다.</p>}
        <hr />
        <div className="row wrap"><label style={{ margin: 0 }}>유효 시간(분)</label><input type="number" min={5} value={ttl} onChange={(e) => setTtl(+e.target.value)} style={{ maxWidth: 100 }} />
          <button className="btn sm" disabled={ev.status === 'closed'} onClick={async () => { if (walk) await act({ type: 'code_revoke', id: walk.id }); await act({ type: 'code_create', kind: 'walkin', count: 1, ttlMinutes: ttl, label: '현장 공용 코드' }, '새 현장 코드 발급'); }}>{walk ? '새 코드로 교체' : '현장 코드 발급'}</button></div>
        <p className="muted" style={{ fontSize: '.85rem' }}>코드가 외부로 유출된 것 같으면 &lsquo;새 코드로 교체&rsquo;하세요. 코드는 매장 안 화면에서만 보여 주세요.</p>
      </div>
      <div className="card">
        <h2>사전 예약자 코드 (1회용)</h2>
        <div className="row wrap"><input type="number" min={1} max={60} value={n} onChange={(e) => setN(+e.target.value)} style={{ maxWidth: 90 }} aria-label="개수" />
          <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} style={{ maxWidth: 160 }} aria-label="메모" placeholder="메모(실명 금지)" />
          <button className="btn sm" disabled={ev.status === 'closed'} onClick={() => act({ type: 'code_create', kind: 'reservation', count: n, ttlMinutes: Math.max(60, Math.round((new Date(ev.ends_at).getTime() - Date.now()) / 60000) + 60), label: label || null }, `${n}개 발급`)}>발급</button>
          <Link className="btn soft sm" href={`/admin/events/${id}/print-codes`} target="_blank">인쇄용 카드</Link></div>
      </div>
      <div className="card scroll-x"><h3>전체 코드</h3>
        <table className="t"><thead><tr><th>코드</th><th>구분</th><th>메모</th><th>사용</th><th>만료</th><th>상태</th><th></th></tr></thead>
          <tbody>{data.codes.map((c: A) => <tr key={c.id}><td style={{ fontFamily: 'monospace', fontSize: '1rem' }}>{c.code}</td><td>{KIND_LABEL[c.kind]}</td><td>{c.label}</td><td>{c.use_count}{c.max_uses ? `/${c.max_uses}` : ''}</td><td>{t(c.expires_at)}</td>
            <td>{c.usable ? <span className="tag ok">사용 가능</span> : <span className="tag">{c.revoked_at ? '중지' : '만료/소진'}</span>}</td>
            <td>{c.usable && <button className="btn soft xs" onClick={() => act({ type: 'code_revoke', id: c.id }, '중지')}>중지</button>}</td></tr>)}</tbody></table></div>
    </>
  );
}

function Settings({ ev, act }: Ctx) {
  const [f, setF] = useState({ title: ev.title, venue: ev.venue, startsAt: local(ev.starts_at), endsAt: local(ev.ends_at), maxPicks: ev.max_picks, lettersEnabled: ev.letters_enabled, letterLimit: ev.letter_limit, requireIdCheck: ev.require_id_check, retentionDays: ev.retention_days });
  return (
    <>
      <div className="card">
        <h2>회차 진행</h2>
        <p>현재 상태: <b>{({ draft: '준비 (참가자 입장 불가)', open: '진행 중', closed: '종료' } as A)[ev.status]}</b></p>
        <div className="row wrap">
          {ev.status !== 'open' && <button className="btn" onClick={() => act({ type: 'set_status', status: 'open' }, '회차를 시작했어요', ev.status === 'closed' ? '종료된 회차를 다시 열까요? 자동 삭제 예약이 취소됩니다.' : undefined)}>{ev.status === 'closed' ? '회차 다시 열기' : '회차 시작 (입장 허용)'}</button>}
          {ev.status === 'open' && <button className="btn danger" onClick={() => act({ type: 'set_status', status: 'closed' }, '회차를 종료했어요', `회차를 종료할까요?\n- 모든 입장 코드 중지\n- 진행 중인 라운드/게임 마감\n- ${ev.retention_days}일 뒤 개인 데이터 자동 삭제`)}>회차 종료</button>}
        </div>
        {ev.status === 'closed' && <p className="muted">자동 삭제 예정: {t(ev.purge_after)}</p>}
      </div>
      <div className="card">
        <h2>회차 정보 수정</h2>
        <div className="grid2">
          <div><label>회차 이름</label><input type="text" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div><label>장소</label><input type="text" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></div>
          <div><label>시작</label><input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div>
          <div><label>종료</label><input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div>
          <div><label>라운드당 최대 선택</label><input type="number" min={1} max={5} value={f.maxPicks} onChange={(e) => setF({ ...f, maxPicks: +e.target.value })} /></div>
          <div><label>1인당 편지 수</label><input type="number" min={0} max={20} value={f.letterLimit} onChange={(e) => setF({ ...f, letterLimit: +e.target.value })} /></div>
          <div><label>종료 후 보관 기간(일)</label><input type="number" min={0} max={90} value={f.retentionDays} onChange={(e) => setF({ ...f, retentionDays: +e.target.value })} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={f.lettersEnabled} onChange={(e) => setF({ ...f, lettersEnabled: e.target.checked })} /><span>비밀 우체국 열기</span></label>
        <label className="check"><input type="checkbox" checked={f.requireIdCheck} onChange={(e) => setF({ ...f, requireIdCheck: e.target.checked })} /><span>신분증 확인 후에만 호감 선택·편지·게임 허용</span></label>
        <button className="btn" onClick={() => act({ type: 'update_event', ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString() }, '저장됨')}>저장</button>
      </div>
      <div className="card">
        <h2>데이터</h2>
        {ev.status === 'closed' && <button className="btn danger" onClick={async () => { if (await act({ type: 'purge_now' }, '삭제 완료', '이 회차의 모든 개인 데이터를 지금 삭제할까요? 익명 통계만 남고 되돌릴 수 없습니다.')) window.location.href = '/admin'; }}>개인 데이터 즉시 삭제</button>}
        {ev.is_test && <button className="btn danger" style={{ marginLeft: 8 }} onClick={async () => { if (await act({ type: 'delete_test_event' }, '삭제됨', '테스트 회차를 통째로 삭제할까요?')) window.location.href = '/admin'; }}>테스트 회차 통째 삭제</button>}
        {ev.status !== 'closed' && !ev.is_test && <p className="muted">회차 종료 후 즉시 삭제할 수 있습니다.</p>}
      </div>
    </>
  );
}

function Stats({ data, ev }: Ctx) {
  const s = data.stats;
  const Dist = ({ title, m, labels }: { title: string; m: Record<string, number>; labels?: Record<string, string> }) => {
    const total = Object.values(m).reduce((a, b) => a + b, 0) || 1;
    return <div className="card"><h3>{title}</h3>{Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
      <div key={k} style={{ margin: '6px 0' }}><div className="spread"><span>{labels?.[k] ?? k}</span><span>{v}명 ({Math.round((v / total) * 100)}%)</span></div><div className="bar"><div style={{ width: `${(v / total) * 100}%` }} /></div></div>))}</div>;
  };
  return (
    <>
      <div className="note">개인을 식별할 수 없는 집계입니다. 회차 종료 시 스냅샷으로 저장되어 개인 데이터 삭제 후에도 남습니다. {ev.is_test && '(테스트 회차)'}</div>
      <div className="kpis">
        <div className="kpi"><div className="n">{s.total}</div><div className="l">총 입장</div></div>
        <div className="kpi"><div className="n">{s.withdrawn}</div><div className="l">참여 철회</div></div>
        <div className="kpi"><div className="n">{s.quizDone}</div><div className="l">검사 완료</div></div>
        {ROUNDS.map((r) => <div key={r} className="kpi"><div className="n">{s.rounds[r].mutualPairs}</div><div className="l">{ROUND_LABEL[r]} 상호 쌍 (제출 {s.rounds[r].submitted}, 미선택 {s.rounds[r].none})</div></div>)}
        <div className="kpi"><div className="n">{s.letters}</div><div className="l">편지</div></div>
        <div className="kpi"><div className="n">{s.balanceVotes}</div><div className="l">밸런스 투표</div></div>
        <div className="kpi"><div className="n">{data.contactStats.exchanged}</div><div className="l">연락처 교환 성사</div></div>
        <div className="kpi"><div className="n">{s.reports}</div><div className="l">신고</div></div>
      </div>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <Dist title="예약/워크인" m={s.byKind} labels={KIND_LABEL} />
        <Dist title="성별" m={s.byGender} labels={GENDER_LABEL} />
        <Dist title="연령대" m={s.byAgeBand} />
        <Dist title="만남 목적" m={s.byPurpose} labels={PURPOSE_LABEL} />
        <Dist title="인연 유형" m={s.byType} />
      </div>
    </>
  );
}

function PersonDetail({ data, P, nameOf, act, pid, close }: Ctx & { pid: string; close: () => void }) {
  const p = P.find((x) => x.id === pid);
  const [m, setM] = useState('');
  const hist = useMemo(() => data.history.filter((h: A) => h.voter_id === pid), [data.history, pid]);
  if (!p) return null;
  const receivedIn = (r: Round) => data.rounds[r].ballots.filter((b: A) => b.targets.includes(pid)).map((b: A) => nameOf(b.voter_id));
  return (
    <div className="modal-bg" onClick={close}><div className="modal" onClick={(e) => e.stopPropagation()}>
      <div className="spread"><h2 style={{ margin: 0 }}>{p.nickname}</h2><button className="btn soft xs" onClick={close}>닫기</button></div>
      <p className="muted">{KIND_LABEL[p.kind]} · {p.gender ? GENDER_LABEL[p.gender] : '-'} · {p.birth_year ?? '-'}년생({p.ageBand}) · 선호 {p.pref_gender ? PREF_GENDER_LABEL[p.pref_gender] : '-'} {p.pref_age_min ?? ''}~{p.pref_age_max ?? ''} · {p.mbti ?? 'MBTI -'} · {p.purpose ? PURPOSE_LABEL[p.purpose] : '-'}</p>
      {p.intro && <p>“{p.intro}”</p>}
      <p>입장 {t(p.created_at)} · 최근 접속 {t(p.last_seen_at)} · 유형 {p.type?.name ?? '검사 전'}</p>
      <h3>호감 선택</h3>
      {ROUNDS.map((r) => { const b = data.rounds[r].ballots.find((x: A) => x.voter_id === pid); return <div key={r}><b>{ROUND_LABEL[r]}</b>: 보냄 {b ? (b.is_none ? '선택하지 않음' : b.targets.map(nameOf).join(', ')) : '미응답'} / 받음 {receivedIn(r).join(', ') || '없음'}</div>; })}
      {hist.length > 0 && <><h3 style={{ marginTop: 10 }}>변경 기록</h3>{hist.map((h: A) => <div key={h.id} className="muted" style={{ fontSize: '.85rem' }}>{t(h.created_at)} [{ROUND_LABEL[h.round]}] {h.is_none ? '선택하지 않음' : h.targets.map(nameOf).join(', ')}</div>)}</>}
      {p.answers && <><h3 style={{ marginTop: 10 }}>검사 응답</h3><table className="t"><tbody>{QUIZ.map((q) => <tr key={q.id}><td>{q.text}</td><td style={{ whiteSpace: 'nowrap' }}>{LIKERT[(p.answers[q.id] ?? 3) - 1]}</td></tr>)}</tbody></table></>}
      <h3 style={{ marginTop: 10 }}>미션 보내기</h3>
      <div className="row"><input type="text" value={m} maxLength={200} onChange={(e) => setM(e.target.value)} placeholder="미션 내용" /><button className="btn sm" disabled={!m.trim()} onClick={async () => { if (await act({ type: 'mission_send', participantIds: [pid], body: m }, '미션 전송')) setM(''); }}>전송</button></div>
    </div></div>
  );
}
