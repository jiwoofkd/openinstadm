'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { TypeCard } from '@/components/TypeCard';
import { api, ClientError } from '@/lib/client';
import { useSync } from '@/lib/use-sync';
import { QUIZ, LIKERT } from '@/lib/quiz';
import { PURPOSE_LABEL, ROUND_LABEL, ROUNDS, type Round } from '@/lib/rules';
import type { ParticipantState } from '@/lib/participant-state';

type S = ParticipantState;
type Cand = S['candidates'][number];
type Tab = 'home' | 'heart' | 'post' | 'game' | 'result' | 'more';

const fmtTime = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export default function ParticipantApp() {
  const { data, error, online, refresh } = useSync<S>('/api/p/state', { pollMs: 4000 });
  const [tab, setTab] = useState<Tab>('home');
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<Cand | null>(null);
  const [redoQuiz, setRedoQuiz] = useState(false);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);

  // 결과 공개 예약 시각이 되면 자동 새로고침
  const revealAt = data?.event.revealAt;
  useEffect(() => {
    if (!revealAt) return;
    const ms = new Date(revealAt).getTime() - Date.now();
    if (ms <= 0 || ms > 6 * 3600_000) return;
    const t = setTimeout(() => void refresh(true), ms + 500);
    return () => clearTimeout(t);
  }, [revealAt, refresh]);

  async function act(body: Record<string, unknown>, okMsg?: string) {
    try {
      await api('/api/p/action', body);
      if (okMsg) setToast(okMsg);
      await refresh(true);
      return true;
    } catch (e) {
      setToast((e as ClientError).message);
      if ((e as ClientError).code === 'stale_target' || (e as ClientError).code === 'round_not_open') await refresh(true);
      return false;
    }
  }

  if (error && (error.status === 401 || error.status === 403)) {
    return (
      <main className="wrap">
        <Brand small />
        <div className="card center">
          <h2>{error.code === 'banned' ? '참여가 제한되었습니다' : '참가 정보가 없어요'}</h2>
          <p className="muted">{error.message}</p>
          {error.code !== 'banned' && <>
            <Link className="btn block" href="/join">입장 코드로 참여하기</Link>
            <div style={{ height: 8 }} />
            <Link className="btn ghost block" href="/recover">복구 코드로 이어하기</Link>
          </>}
        </div>
      </main>
    );
  }
  if (!data) {
    return <main className="wrap"><Brand small />{!online && <div className="offline">연결이 끊겼어요. 다시 연결되면 자동으로 불러옵니다.</div>}<p className="center muted">불러오는 중…</p></main>;
  }

  const { event: ev, me } = data;
  const closed = ev.status === 'closed';
  const unread = data.letters.inbox.filter((l) => !l.readAt).length;
  const openRound = ROUNDS.find((r) => ev.rounds[r] === 'open');
  const needQuiz = !me.quizDone || redoQuiz;

  if (needQuiz && !closed && me.status !== 'withdrawn') {
    return <Quiz initial={redoQuiz ? (me.answers as Record<string, number> | null) : null} onDone={async (answers) => {
      const ok = await act({ type: 'quiz', answers }, '검사 완료! 나의 인연 유형이 도착했어요.');
      if (ok) { setRedoQuiz(false); setTab('home'); }
    }} onSkip={redoQuiz ? () => setRedoQuiz(false) : undefined} offline={!online} />;
  }

  return (
    <main className="wrap">
      {!online && <div className="offline">연결이 끊겼어요. 다시 연결되면 자동으로 불러옵니다.</div>}
      <div className="spread" style={{ paddingTop: 8 }}>
        <div>
          <div className="muted" style={{ fontSize: '.75rem', letterSpacing: '.2em' }}>MIYEOL CONNECTION LAB</div>
          <div style={{ fontFamily: 'var(--serif)', color: 'var(--burgundy)', fontSize: '1.1rem' }}>{ev.title}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <b>{me.nickname}</b><br />
          <span className={`tag ${me.kind === 'reservation' ? 'dark' : ''}`}>{me.kind === 'reservation' ? '예약' : '워크인'}</span>
          {me.status === 'left' && <span className="tag warn">퇴장</span>}
        </div>
      </div>

      {closed && <div className="note">회차가 종료되었어요. 결과와 연락처 교환은 {fmtTime(ev.purgeAfter)}까지 확인할 수 있고, 이후 모든 개인 데이터가 자동 삭제됩니다.</div>}
      {me.status === 'left' && !closed && (
        <div className="note spread"><span>퇴장 상태예요. 다른 참가자의 선택 목록에서 빠져 있어요.</span>
          <button className="btn sm" onClick={() => act({ type: 'return' }, '다시 참여했어요!')}>다시 참여</button></div>
      )}
      {ev.requireIdCheck && !me.idChecked && !closed && <div className="note">사회자에게 <b>신분증 확인</b>을 받아 주세요. 확인 후 호감 선택과 편지 보내기가 열립니다.</div>}

      {tab === 'home' && <Home data={data} go={setTab} openDetail={setDetail} act={act} />}
      {tab === 'heart' && <Hearts data={data} act={act} openDetail={setDetail} />}
      {tab === 'post' && <PostOffice data={data} act={act} />}
      {tab === 'game' && <Game data={data} act={act} />}
      {tab === 'result' && <Results data={data} act={act} />}
      {tab === 'more' && <More data={data} act={act} redoQuiz={() => setRedoQuiz(true)} />}

      {detail && <Detail c={detail} data={data} act={act} close={() => setDetail(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}

      <nav className="tabs" aria-label="메뉴">
        {([
          ['home', '홈', '◇'], ['heart', '호감', '♡'], ['post', '우체국', '✉'], ['game', '게임', '⚖'], ['result', '결과', '✧'], ['more', '더보기', '≡'],
        ] as [Tab, string, string][]).map(([k, l, i]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); window.scrollTo(0, 0); }}>
            <span className="ico">{i}</span>{l}
            {k === 'post' && unread > 0 && <span className="dot" />}
            {k === 'heart' && openRound && !data.ballots[openRound] && <span className="dot" />}
            {k === 'game' && data.balance?.status === 'open' && !data.balance.myChoice && <span className="dot" />}
            {k === 'result' && ev.revealed && <span className="dot" />}
          </button>
        ))}
      </nav>
    </main>
  );
}

type Act = (body: Record<string, unknown>, okMsg?: string) => Promise<boolean>;

function Quiz({ initial, onDone, onSkip, offline }: { initial: Record<string, number> | null; onDone: (a: Record<string, number>) => void; onSkip?: () => void; offline: boolean }) {
  const [a, setA] = useState<Record<string, number>>(initial || {});
  const done = QUIZ.filter((q) => a[q.id]).length;
  return (
    <main className="wrap">
      {offline && <div className="offline">연결이 끊겼어요. 답변은 화면에 남아 있어요.</div>}
      <Brand small />
      <div className="card">
        <h2>연애관 · 생활패턴 검사</h2>
        <p className="muted">정답은 없어요. 지금의 나에 가까운 쪽을 골라 주세요. ({done}/{QUIZ.length})</p>
        <div className="bar rose"><div style={{ width: `${(done / QUIZ.length) * 100}%` }} /></div>
      </div>
      {QUIZ.map((q, i) => (
        <div className="card" key={q.id} style={{ padding: 14 }}>
          <div style={{ fontWeight: 600 }}>{i + 1}. {q.text}</div>
          <div className="likert">
            {LIKERT.map((l, j) => (
              <button key={l} className={a[q.id] === j + 1 ? 'on' : ''} onClick={() => setA({ ...a, [q.id]: j + 1 })}>{l}</button>
            ))}
          </div>
        </div>
      ))}
      <button className="btn block" disabled={done < QUIZ.length} onClick={() => onDone(a)}>결과 카드 받기</button>
      {onSkip && <><div style={{ height: 8 }} /><button className="btn ghost block" onClick={onSkip}>취소</button></>}
    </main>
  );
}

function PersonRow({ c, on, onClick, showSim = true }: { c: Cand; on?: boolean; onClick: () => void; showSim?: boolean }) {
  return (
    <button className={`person ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      <div className="av">{c.nickname.slice(0, 1)}</div>
      <div className="meta">
        <div className="name">{c.nickname} {c.type && <span className="tag rose">{c.type.name}</span>}</div>
        <div className="sub">{[c.gender, c.ageBand, c.mbti, c.purpose && PURPOSE_LABEL[c.purpose]].filter(Boolean).join(' · ')}</div>
        {c.intro && <div className="sub">“{c.intro}”</div>}
      </div>
      {showSim && c.similarity !== null && <div className="sim">응답 유사도<br />{c.similarity}%</div>}
    </button>
  );
}

function Home({ data, go, openDetail, act }: { data: S; go: (t: Tab) => void; openDetail: (c: Cand) => void; act: Act }) {
  const { me, event: ev } = data;
  const openRound = ROUNDS.find((r) => ev.rounds[r] === 'open');
  const recs = data.recommendations.map((id) => data.candidates.find((c) => c.id === id)).filter(Boolean) as Cand[];
  return (
    <>
      {me.type && <TypeCard type={me.type} nickname={me.nickname} />}
      {openRound && (
        <div className="card" style={{ borderColor: 'var(--burgundy)' }}>
          <div className="spread"><div><b>{ROUND_LABEL[openRound]} 호감 선택</b>이 열렸어요.<br />
            <small className="muted">{data.ballots[openRound] ? '선택을 저장했어요. 마감 전까지 바꿀 수 있어요.' : '아직 선택하지 않았어요.'}</small></div>
            <button className="btn sm" onClick={() => go('heart')}>선택하기</button></div>
        </div>
      )}
      {data.balance?.status === 'open' && (
        <div className="card"><div className="spread"><div><b>밸런스게임 진행 중</b><br /><small className="muted">{data.balance.prompt}</small></div>
          <button className="btn sm" onClick={() => go('game')}>투표</button></div></div>
      )}
      {ev.revealed && <div className="card"><div className="spread"><b>결과가 공개되었어요.</b><button className="btn sm" onClick={() => go('result')}>확인</button></div></div>}

      {data.missions.length > 0 && (
        <div className="card">
          <h3>나의 대화 미션</h3>
          {data.missions.map((m) => (
            <label key={m.id} className="check" style={{ opacity: m.done_at ? 0.6 : 1 }}>
              <input type="checkbox" checked={!!m.done_at} onChange={(e) => act({ type: 'mission_done', id: m.id, done: e.target.checked }, e.target.checked ? '미션 완료!' : undefined)} />
              <span style={{ textDecoration: m.done_at ? 'line-through' : 'none' }}>{m.body}</span>
            </label>
          ))}
        </div>
      )}

      <div className="card">
        <h3>오늘의 추천 인연</h3>
        <p className="muted" style={{ fontSize: '.82rem' }}>서로의 선호 조건이 맞는 분 중 검사 응답이 비슷한 순서예요. 퍼센트는 <b>응답 유사도</b>이며 연애 성공 확률이 아니에요.</p>
        {recs.length === 0 && <p className="muted">아직 추천할 분이 없어요. 참가자가 늘어나면 자동으로 채워져요.</p>}
        {recs.map((c) => <PersonRow key={c.id} c={c} onClick={() => openDetail(c)} />)}
        <button className="btn ghost block sm" onClick={() => go('heart')}>전체 참가자 보기 ({data.candidates.length}명)</button>
      </div>
    </>
  );
}

function Hearts({ data, act, openDetail }: { data: S; act: Act; openDetail: (c: Cand) => void }) {
  const { event: ev } = data;
  const current = ROUNDS.find((r) => ev.rounds[r] === 'open') ?? null;
  const [round, setRound] = useState<Round>(current ?? (ROUNDS.slice().reverse().find((r) => ev.rounds[r] === 'closed') ?? 'first'));
  useEffect(() => { if (current) setRound(current); }, [current]);
  const saved = data.ballots[round];
  const candIds = useMemo(() => new Set(data.candidates.map((c) => c.id)), [data.candidates]);
  const [sel, setSel] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [onlyRec, setOnlyRec] = useState(false);
  useEffect(() => {
    setSel((saved?.targets || []).filter((t) => candIds.has(t)));
    setNone(!!saved?.none);
  }, [round, saved?.updatedAt, candIds, saved?.targets, saved?.none]);
  const state = ev.rounds[round];
  const editable = state === 'open' && ev.status === 'open' && data.me.status === 'active';
  const nameOf = (id: string) => data.candidates.find((c) => c.id === id)?.nickname ?? '(퇴장/차단된 참가자)';
  const list = onlyRec ? data.candidates.filter((c) => data.recommendations.includes(c.id)) : data.candidates;
  const toggle = (id: string) => {
    if (!editable) return;
    setNone(false);
    setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length >= ev.maxPicks ? s : [...s, id]);
  };
  const dirty = JSON.stringify([...sel].sort()) !== JSON.stringify([...(saved?.targets || [])].filter((t) => candIds.has(t)).sort()) || none !== !!saved?.none;

  return (
    <>
      <div className="chips" style={{ margin: '12px 0' }}>
        {ROUNDS.map((r) => (
          <button key={r} className={`chip ${round === r ? 'on' : ''}`} onClick={() => setRound(r)}>
            {ROUND_LABEL[r]} {ev.rounds[r] === 'open' ? '· 진행 중' : ev.rounds[r] === 'closed' ? '· 마감' : '· 대기'}
          </button>
        ))}
      </div>
      <div className="card">
        <h2>{ROUND_LABEL[round]} 호감 선택</h2>
        {state === 'pending' && <p className="muted">아직 시작 전이에요. 사회자가 시작하면 알려 드릴게요.</p>}
        {state === 'closed' && <p className="muted">마감되었어요.</p>}
        <p style={{ fontSize: '.88rem' }}>최대 <b>{ev.maxPicks}명</b>까지 고를 수 있어요. 내 선택은 <b>다른 참가자에게 공개되지 않으며</b>, 최종 선택이 서로 맞을 때만 결과로 알려 드려요.</p>
        {saved && <div className="note">저장된 선택: {saved.none ? '선택하지 않음' : saved.targets.map(nameOf).join(', ')} <small className="muted">({fmtTime(saved.updatedAt)})</small></div>}
        {editable && (
          <>
            <label className="check"><input type="checkbox" checked={onlyRec} onChange={(e) => setOnlyRec(e.target.checked)} /><span>추천 인연만 보기</span></label>
            {list.length === 0 && <p className="muted">선택할 수 있는 참가자가 아직 없어요.</p>}
            {list.map((c) => (
              <div key={c.id} className="row">
                <div style={{ flex: 1, minWidth: 0 }}><PersonRow c={c} on={sel.includes(c.id)} onClick={() => toggle(c.id)} /></div>
                <button className="btn soft xs" style={{ flex: 'none', padding: '0 8px' }} onClick={() => openDetail(c)} aria-label={`${c.nickname} 프로필 보기`}>보기</button>
              </div>
            ))}
            <button className={`person ${none ? 'on' : ''}`} onClick={() => { setNone(!none); setSel([]); }} aria-pressed={none}>
              <div className="av">–</div><div className="meta"><div className="name">선택하지 않음</div><div className="sub">이번 라운드는 누구도 선택하지 않을래요.</div></div>
            </button>
            <button className="btn block" disabled={!dirty || (!none && sel.length === 0)} onClick={() => act({ type: 'ballot', round, targets: none ? [] : sel, none }, '선택을 저장했어요.')}>
              {saved ? '선택 변경 저장' : '선택 저장'} ({none ? '선택 안 함' : `${sel.length}/${ev.maxPicks}`})
            </button>
          </>
        )}
      </div>
    </>
  );
}

function PostOffice({ data, act }: { data: S; act: Act }) {
  const { event: ev } = data;
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const [anon, setAnon] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const can = ev.lettersEnabled && ev.status === 'open' && data.me.status === 'active';
  return (
    <>
      <div className="card">
        <h2>비밀 우체국</h2>
        <p className="muted" style={{ fontSize: '.88rem' }}>마음을 편지로 전해 보세요. 익명으로 보내면 받는 사람에게 이름이 보이지 않아요. (사회자는 안전 관리를 위해 내용을 확인할 수 있어요)</p>
        <h3>받은 편지 ({data.letters.inbox.length})</h3>
        {data.letters.inbox.length === 0 && <p className="muted">아직 도착한 편지가 없어요.</p>}
        {data.letters.inbox.map((l) => (
          <div key={l.id} style={{ margin: '10px 0' }}>
            {openId === l.id || l.readAt ? (
              <div className="letter"><p style={{ whiteSpace: 'pre-wrap' }}>{l.body}</p>
                <div className="spread"><small className="muted">{l.from ? `From. ${l.from}` : 'From. 익명의 누군가'}</small><small className="muted">{fmtTime(l.createdAt)}</small></div></div>
            ) : (
              <button className="person" onClick={() => { setOpenId(l.id); void act({ type: 'letter_read', id: l.id }); }}>
                <div className="av">✉</div><div className="meta"><div className="name">새 편지가 도착했어요</div><div className="sub">눌러서 열어 보기</div></div>
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="card">
        <h3>편지 쓰기 <small className="muted">(남은 편지 {data.letters.remaining}통)</small></h3>
        {!can ? <p className="muted">{ev.lettersEnabled ? '지금은 편지를 보낼 수 없어요.' : '사회자가 우체국을 열면 편지를 보낼 수 있어요.'}</p> : (
          <>
            <label htmlFor="to">받는 사람</label>
            <select id="to" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">선택해 주세요</option>
              {data.candidates.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
            </select>
            <label htmlFor="body">내용 <small>({body.length}/300)</small></label>
            <textarea id="body" maxLength={300} value={body} onChange={(e) => setBody(e.target.value)} placeholder="연락처나 실명은 적지 말아 주세요." />
            <label className="check"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /><span>익명으로 보내기</span></label>
            <button className="btn block" disabled={!to || !body.trim() || data.letters.remaining <= 0}
              onClick={async () => { if (await act({ type: 'letter', to, body, anonymous: anon }, '편지를 부쳤어요.')) { setBody(''); setTo(''); } }}>편지 부치기</button>
          </>
        )}
      </div>
      {data.letters.outbox.length > 0 && (
        <div className="card">
          <h3>보낸 편지</h3>
          {data.letters.outbox.map((l) => (
            <div key={l.id} className="note"><b>To. {l.to}</b> {l.anonymous && <span className="tag">익명</span>} {l.read && <span className="tag ok">읽음</span>}<br />{l.body}</div>
          ))}
        </div>
      )}
    </>
  );
}

function Game({ data, act }: { data: S; act: Act }) {
  const b = data.balance;
  if (!b) return <div className="card"><h2>연애 밸런스게임</h2><p className="muted">사회자가 질문을 시작하면 여기에 나타나요.</p></div>;
  const total = b.tally.a + b.tally.b;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const open = b.status === 'open' && data.me.status === 'active';
  return (
    <div className="card">
      <span className={`tag ${b.status === 'open' ? 'dark' : ''}`}>{b.status === 'open' ? '실시간 투표 중' : '투표 마감'}</span>
      <h2 style={{ marginTop: 10 }}>{b.prompt}</h2>
      {(['a', 'b'] as const).map((k) => (
        <div key={k} style={{ margin: '14px 0' }}>
          <button className={`person ${b.myChoice === k ? 'on' : ''}`} disabled={!open} onClick={() => act({ type: 'balance', questionId: b.id, choice: k })}>
            <div className="av">{k.toUpperCase()}</div><div className="meta"><div className="name">{k === 'a' ? b.option_a : b.option_b}</div></div>
            <div className="sim">{pct(b.tally[k])}%</div>
          </button>
          <div className={`bar ${k === 'b' ? 'rose' : ''}`}><div style={{ width: `${pct(b.tally[k])}%` }} /></div>
        </div>
      ))}
      <p className="muted center">총 {total}명 참여 · 개인별 선택은 공개되지 않아요{open ? ' · 마감 전까지 바꿀 수 있어요' : ''}</p>
    </div>
  );
}

function Results({ data, act }: { data: S; act: Act }) {
  const { event: ev } = data;
  const [contact, setContact] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  if (!ev.revealed || !data.results) {
    return (
      <div className="card center">
        <h2>결과 공개 전</h2>
        <p className="muted">{ev.revealAt && new Date(ev.revealAt) > new Date() ? `${fmtTime(ev.revealAt)}에 공개될 예정이에요.` : '최종 선택이 마감되고 사회자가 공개하면 이곳에서 확인할 수 있어요.'}</p>
      </div>
    );
  }
  const matches = data.results.matches;
  return (
    <>
      <div className="card center">
        <h2>{matches.length ? `상호 호감 ${matches.length}건` : '이번에는 엇갈렸어요'}</h2>
        <p className="muted">{matches.length ? '최종 선택에서 서로를 고른 분이에요. 결과는 두 사람에게만 보여요.' : '최종 선택이 서로 맞은 분이 없어요. 오늘의 미열이 다음 인연으로 이어지길 바라요.'}</p>
      </div>
      {matches.map((m) => (
        <div className="card" key={m.id}>
          <div className="letter">
            <h2 style={{ margin: 0 }}>{m.nickname}</h2>
            {m.type && <span className="tag rose">{m.type.name}</span>}
          </div>
          <h3 style={{ marginTop: 14 }}>연락처 교환</h3>
          <p className="muted" style={{ fontSize: '.85rem' }}>두 사람 모두 연락처를 입력해야 서로에게 공개돼요. 사회자도 볼 수 없도록 암호화돼요.</p>
          {m.theirContact && <div className="note"><b>{m.nickname}님의 연락처</b>: {m.theirContact}</div>}
          {m.iShared ? (
            <div className="spread"><small>내가 공유한 연락처: <b>{m.myContact}</b>{!m.theyShared && ' · 상대의 동의를 기다리는 중'}</small>
              <button className="btn soft xs" onClick={() => act({ type: 'contact_revoke', targetId: m.id }, '공유를 취소했어요.')}>공유 취소</button></div>
          ) : (ev.status !== 'purged') && (
            <div className="row">
              <input type="text" placeholder="전화번호, 카카오톡 ID 등" value={contact[m.id] || ''} onChange={(e) => setContact({ ...contact, [m.id]: e.target.value })} />
              <button className="btn sm" disabled={!contact[m.id]?.trim()} onClick={() => act({ type: 'contact', targetId: m.id, contact: contact[m.id] }, '연락처 공유에 동의했어요.')}>동의</button>
            </div>
          )}
          <h3 style={{ marginTop: 14 }}>애프터 신청</h3>
          {m.afterReceived && (
            <div className="note"><b>{m.nickname}님이 애프터를 신청했어요.</b>{m.afterReceived.message && <><br />“{m.afterReceived.message}”</>}
              {m.afterReceived.status === 'pending' ? (
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn sm" onClick={() => act({ type: 'after_respond', id: m.afterReceived!.id, accept: true }, '애프터를 수락했어요!')}>수락</button>
                  <button className="btn ghost sm" onClick={() => act({ type: 'after_respond', id: m.afterReceived!.id, accept: false }, '정중히 거절했어요.')}>거절</button>
                </div>
              ) : <div><span className="tag">{m.afterReceived.status === 'accepted' ? '수락함' : m.afterReceived.status === 'declined' ? '거절함' : '취소됨'}</span></div>}
            </div>
          )}
          {m.afterSent && m.afterSent.status !== 'cancelled' ? (
            <div className="spread"><small>내 신청: <span className="tag">{m.afterSent.status === 'pending' ? '응답 대기' : m.afterSent.status === 'accepted' ? '수락됨' : '거절됨'}</span></small>
              {m.afterSent.status === 'pending' && <button className="btn soft xs" onClick={() => act({ type: 'after_cancel', id: m.afterSent!.id }, '신청을 취소했어요.')}>취소</button>}</div>
          ) : (
            <div className="row">
              <input type="text" maxLength={200} placeholder="예: 다음 주 금요일, 미열에서 한 잔 더?" value={msg[m.id] || ''} onChange={(e) => setMsg({ ...msg, [m.id]: e.target.value })} />
              <button className="btn sm" onClick={() => act({ type: 'after', targetId: m.id, message: msg[m.id]?.trim() || null }, '애프터를 신청했어요.')}>신청</button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

function More({ data, act, redoQuiz }: { data: S; act: Act; redoQuiz: () => void }) {
  const { me, event: ev } = data;
  const [p, setP] = useState({ intro: me.intro || '', mbti: me.mbti || '', purpose: me.purpose || 'open', prefGender: me.prefGender || 'any', prefAgeMin: me.prefAgeMin?.toString() || '', prefAgeMax: me.prefAgeMax?.toString() || '' });
  const [rep, setRep] = useState({ reason: 'harassment', detail: '', target: '' });
  const [confirmW, setConfirmW] = useState(false);
  return (
    <>
      <div className="card">
        <h2>프로필 수정</h2>
        <label>만남 목적</label>
        <div className="chips">{Object.entries(PURPOSE_LABEL).map(([v, l]) => <button key={v} className={`chip ${p.purpose === v ? 'on' : ''}`} onClick={() => setP({ ...p, purpose: v })}>{l}</button>)}</div>
        <label>만나고 싶은 상대</label>
        <div className="chips">{[['male', '남성'], ['female', '여성'], ['any', '상관없음']].map(([v, l]) => <button key={v} className={`chip ${p.prefGender === v ? 'on' : ''}`} onClick={() => setP({ ...p, prefGender: v })}>{l}</button>)}</div>
        <label>선호 연령대(만 나이)</label>
        <div className="grid2"><input type="number" value={p.prefAgeMin} onChange={(e) => setP({ ...p, prefAgeMin: e.target.value })} placeholder="최소" aria-label="최소" /><input type="number" value={p.prefAgeMax} onChange={(e) => setP({ ...p, prefAgeMax: e.target.value })} placeholder="최대" aria-label="최대" /></div>
        <label>MBTI</label>
        <select value={p.mbti} onChange={(e) => setP({ ...p, mbti: e.target.value })}><option value="">선택 안 함</option>{['ISTJ','ISFJ','INFJ','INTJ','ISTP','ISFP','INFP','INTP','ESTP','ESFP','ENFP','ENTP','ESTJ','ESFJ','ENFJ','ENTJ'].map((m) => <option key={m}>{m}</option>)}</select>
        <label>한 줄 소개</label>
        <input type="text" maxLength={60} value={p.intro} onChange={(e) => setP({ ...p, intro: e.target.value })} />
        <div style={{ height: 10 }} />
        <button className="btn block" onClick={() => act({ type: 'profile', intro: p.intro.trim() || null, mbti: p.mbti || null, purpose: p.purpose, prefGender: p.prefGender, prefAgeMin: p.prefAgeMin ? +p.prefAgeMin : null, prefAgeMax: p.prefAgeMax ? +p.prefAgeMax : null }, '프로필을 저장했어요.')}>저장</button>
        <div style={{ height: 8 }} />
        <button className="btn ghost block" onClick={redoQuiz} disabled={ev.status !== 'open'}>연애관 검사 다시 하기</button>
      </div>

      <div className="card">
        <h3>차단한 참가자</h3>
        {data.blocks.length === 0 ? <p className="muted">없음</p> : data.blocks.map((b) => (
          <div key={b.id} className="spread" style={{ margin: '6px 0' }}><span>{b.nickname}</span><button className="btn soft xs" onClick={() => act({ type: 'unblock', targetId: b.id }, '차단을 해제했어요.')}>해제</button></div>
        ))}
      </div>

      <div className="card">
        <h3>신고하기</h3>
        <p className="muted" style={{ fontSize: '.85rem' }}>불편한 일이 있으면 바로 알려 주세요. 사회자만 확인합니다. 급한 상황은 직원에게 직접 말씀해 주세요.</p>
        <select value={rep.target} onChange={(e) => setRep({ ...rep, target: e.target.value })} aria-label="대상">
          <option value="">대상 없음(전체 운영 관련)</option>
          {data.candidates.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
        </select>
        <div style={{ height: 8 }} />
        <select value={rep.reason} onChange={(e) => setRep({ ...rep, reason: e.target.value })} aria-label="사유">
          <option value="harassment">불쾌한 언행·괴롭힘</option><option value="inappropriate">부적절한 내용</option>
          <option value="fake">허위 정보</option><option value="minor">미성년자 의심</option><option value="other">기타</option>
        </select>
        <div style={{ height: 8 }} />
        <textarea maxLength={500} placeholder="상황을 간단히 적어 주세요(선택)" value={rep.detail} onChange={(e) => setRep({ ...rep, detail: e.target.value })} />
        <button className="btn block" onClick={async () => { if (await act({ type: 'report', targetId: rep.target || null, reason: rep.reason, detail: rep.detail.trim() || null }, '신고가 접수되었어요. 사회자가 확인할게요.')) setRep({ reason: 'harassment', detail: '', target: '' }); }}>신고 접수</button>
      </div>

      <div className="card">
        <h3>참여 상태</h3>
        {me.status === 'active' && ev.status === 'open' && <button className="btn ghost block" onClick={() => act({ type: 'leave' }, '퇴장 처리했어요. 언제든 다시 참여할 수 있어요.')}>잠시 퇴장하기 (매칭 대상에서 제외)</button>}
        {me.status === 'left' && ev.status === 'open' && <button className="btn block" onClick={() => act({ type: 'return' }, '다시 참여했어요!')}>다시 참여하기</button>}
        <hr />
        {!confirmW ? <button className="btn danger block" onClick={() => setConfirmW(true)}>참여 철회 (내 데이터 즉시 삭제)</button> : (
          <div className="note">
            <p><b>정말 철회할까요?</b> 프로필, 검사 응답, 호감 선택, 편지, 연락처 공유가 즉시 삭제되고 되돌릴 수 없어요.</p>
            <div className="row"><button className="btn danger sm" onClick={async () => { if (await act({ type: 'withdraw' })) window.location.href = '/'; }}>철회하고 삭제</button>
              <button className="btn ghost sm" onClick={() => setConfirmW(false)}>취소</button></div>
          </div>
        )}
        <p className="center" style={{ marginTop: 12 }}><Link href="/privacy">개인정보 처리 안내</Link></p>
      </div>
    </>
  );
}

function Detail({ c, data, act, close }: { c: Cand; data: S; act: Act; close: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${c.nickname} 프로필`}>
        <div className="spread"><h2 style={{ margin: 0 }}>{c.nickname}</h2><button className="btn soft xs" onClick={close}>닫기</button></div>
        <p className="muted">{[c.gender, c.ageBand, c.mbti, c.purpose && PURPOSE_LABEL[c.purpose]].filter(Boolean).join(' · ')}</p>
        {c.intro && <div className="letter"><p style={{ margin: 0 }}>“{c.intro}”</p></div>}
        {c.type && <p style={{ marginTop: 12 }}><span className="tag rose">{c.type.name}</span> {c.type.desc}</p>}
        {c.similarity !== null && <p>나와의 <b>응답 유사도 {c.similarity}%</b> <small className="muted">(연애 성공 확률 아님)</small></p>}
        {!c.prefMatch && <p className="muted" style={{ fontSize: '.85rem' }}>서로의 선호 조건(성별·연령대)과 다를 수 있어요.</p>}
        <hr />
        {!confirm ? <button className="btn ghost block sm" onClick={() => setConfirm(true)}>이 참가자 차단</button> : (
          <div className="note"><p>차단하면 서로 목록에서 보이지 않고, 서로를 향한 호감 선택·편지·연락처 교환이 정리돼요.</p>
            <button className="btn danger sm" onClick={async () => { if (await act({ type: 'block', targetId: c.id }, '차단했어요.')) close(); }}>차단하기</button></div>
        )}
        <p className="muted" style={{ fontSize: '.8rem', marginTop: 10 }}>신고는 [더보기 → 신고하기]에서 할 수 있어요. 남은 편지 {data.letters.remaining}통.</p>
      </div>
    </div>
  );
}
