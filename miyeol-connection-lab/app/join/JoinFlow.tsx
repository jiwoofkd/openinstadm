'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { HostViewNotice, PrivacySummary } from '@/components/ConsentText';
import { api, ClientError } from '@/lib/client';
import { isAdult } from '@/lib/rules';

const MBTIS = ['ISTJ','ISFJ','INFJ','INTJ','ISTP','ISFP','INFP','INTP','ESTP','ESFP','ENFP','ENTP','ESTJ','ESFJ','ENFJ','ENTJ'];

export default function JoinFlow() {
  const router = useRouter();
  const sp = useSearchParams();
  const [step, setStep] = useState<'code' | 'consent' | 'profile' | 'done'>('code');
  const [code, setCode] = useState((sp.get('code') || '').toUpperCase());
  const [eventInfo, setEventInfo] = useState<{ title: string; venue: string } | null>(null);
  const [kind, setKind] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState({ adult: false, privacy: false, hostView: false });
  const [f, setF] = useState({
    nickname: '', birthYear: '', gender: '', prefGender: '', prefAgeMin: '', prefAgeMax: '', mbti: '', purpose: '', intro: '',
  });
  const [nickState, setNickState] = useState<'idle' | 'ok' | 'taken'>('idle');
  const [recovery, setRecovery] = useState('');

  async function checkCode(c = code) {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ event: { title: string; venue: string }; kind: string; alreadyJoined: boolean }>('/api/p/code', { code: c });
      if (r.alreadyJoined) { router.replace('/me'); return; }
      setEventInfo(r.event); setKind(r.kind); setStep('consent');
    } catch (e) { setErr((e as ClientError).message); } finally { setBusy(false); }
  }
  useEffect(() => { if (sp.get('code')) void checkCode(sp.get('code')!.toUpperCase()); /* eslint-disable-next-line */ }, []);

  async function checkNick() {
    if (!f.nickname) return;
    try {
      const r = await api<{ nicknameAvailable: boolean }>('/api/p/code', { code, nickname: f.nickname });
      setNickState(r.nicknameAvailable ? 'ok' : 'taken');
      setErr('');
    } catch (e) { setErr((e as ClientError).message); setNickState('idle'); }
  }

  async function submit() {
    setErr('');
    const by = Number(f.birthYear);
    if (!by || !isAdult(by)) { setErr('성인(연 나이 19세 이상)만 참여할 수 있어요.'); return; }
    if (!f.gender || !f.prefGender || !f.purpose) { setErr('성별, 선호 상대, 만남 목적을 선택해 주세요.'); return; }
    setBusy(true);
    try {
      const r = await api<{ recoveryCode?: string; existing?: boolean }>('/api/p/register', {
        code, nickname: f.nickname.trim(), birthYear: by, gender: f.gender, prefGender: f.prefGender,
        prefAgeMin: f.prefAgeMin ? Number(f.prefAgeMin) : null, prefAgeMax: f.prefAgeMax ? Number(f.prefAgeMax) : null,
        mbti: f.mbti || null, purpose: f.purpose, intro: f.intro.trim() || null, consents: consent,
      });
      if (r.existing) { router.replace('/me'); return; }
      setRecovery(r.recoveryCode || ''); setStep('done');
    } catch (e) {
      const ce = e as ClientError;
      if (ce.code === 'dup_nick') setNickState('taken');
      setErr(ce.message);
    } finally { setBusy(false); }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF({ ...f, [k]: e.target.value }); if (k === 'nickname') setNickState('idle');
  };
  const pick = (k: keyof typeof f, v: string) => setF({ ...f, [k]: f[k] === v ? '' : v });

  return (
    <main className="wrap">
      <Brand small />
      {err && <div className="err" role="alert">{err}</div>}

      {step === 'code' && (
        <div className="card">
          <h2>입장 코드</h2>
          <p className="muted">매장 안 안내판 또는 사회자에게 받은 6자리 코드를 입력해 주세요.</p>
          <input className="code-input" type="text" inputMode="text" autoCapitalize="characters" autoComplete="off" maxLength={8}
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} aria-label="입장 코드" />
          <div style={{ height: 12 }} />
          <button className="btn block" disabled={busy || code.length < 6} onClick={() => checkCode()}>확인</button>
          <p className="center" style={{ marginTop: 14 }}><Link href="/recover">이미 참여했는데 화면이 사라졌어요</Link></p>
        </div>
      )}

      {step === 'consent' && eventInfo && (
        <div className="card">
          <span className="tag dark">{kind === 'reservation' ? '사전 예약' : '현장 참여'}</span>
          <h2 style={{ marginTop: 8 }}>{eventInfo.title}</h2>
          <p className="muted">{eventInfo.venue}</p>
          <PrivacySummary />
          <HostViewNotice />
          <label className="check"><input type="checkbox" checked={consent.adult} onChange={(e) => setConsent({ ...consent, adult: e.target.checked })} />
            <span>저는 연 나이 19세 이상 성인이며, 매장 직원의 신분증 확인 요청에 응하겠습니다.</span></label>
          <label className="check"><input type="checkbox" checked={consent.privacy} onChange={(e) => setConsent({ ...consent, privacy: e.target.checked })} />
            <span>위 개인정보 수집·이용 및 보관 기간에 동의합니다.</span></label>
          <label className="check"><input type="checkbox" checked={consent.hostView} onChange={(e) => setConsent({ ...consent, hostView: e.target.checked })} />
            <span>사회자가 진행을 위해 위에 안내된 범위의 정보를 열람하는 것에 동의합니다.</span></label>
          <button className="btn block" disabled={!consent.adult || !consent.privacy || !consent.hostView} onClick={() => setStep('profile')}>동의하고 계속</button>
        </div>
      )}

      {step === 'profile' && (
        <div className="card">
          <h2>프로필</h2>
          <label htmlFor="nick">닉네임 <small>(2~10자, 이 회차에서 유일)</small></label>
          <div className="row">
            <input id="nick" type="text" value={f.nickname} onChange={set('nickname')} onBlur={checkNick} maxLength={10} autoComplete="off" />
            <button className="btn soft sm" type="button" onClick={checkNick}>확인</button>
          </div>
          {nickState === 'ok' && <small style={{ color: 'var(--ok)' }}>사용할 수 있는 닉네임이에요.</small>}
          {nickState === 'taken' && <small style={{ color: '#a33' }}>이미 사용 중인 닉네임이에요.</small>}

          <label htmlFor="by">출생연도 <small>(다른 참가자에게는 연령대만 보여요)</small></label>
          <input id="by" type="number" inputMode="numeric" placeholder="예: 1996" value={f.birthYear} onChange={set('birthYear')} />

          <label>성별</label>
          <div className="chips">{[['male', '남성'], ['female', '여성'], ['other', '밝히지 않음']].map(([v, l]) => (
            <button key={v} type="button" className={`chip ${f.gender === v ? 'on' : ''}`} onClick={() => pick('gender', v)}>{l}</button>))}</div>

          <label>만나고 싶은 상대</label>
          <div className="chips">{[['male', '남성'], ['female', '여성'], ['any', '상관없음']].map(([v, l]) => (
            <button key={v} type="button" className={`chip ${f.prefGender === v ? 'on' : ''}`} onClick={() => pick('prefGender', v)}>{l}</button>))}</div>

          <label>선호 연령대 <small>(만 나이, 비워두면 상관없음)</small></label>
          <div className="grid2">
            <input type="number" inputMode="numeric" placeholder="최소 예: 25" value={f.prefAgeMin} onChange={set('prefAgeMin')} aria-label="최소 나이" />
            <input type="number" inputMode="numeric" placeholder="최대 예: 35" value={f.prefAgeMax} onChange={set('prefAgeMax')} aria-label="최대 나이" />
          </div>

          <label>만남 목적</label>
          <div className="chips">{[['romance', '설레는 인연'], ['friend', '좋은 술친구'], ['talk', '가벼운 대화'], ['open', '열린 마음']].map(([v, l]) => (
            <button key={v} type="button" className={`chip ${f.purpose === v ? 'on' : ''}`} onClick={() => pick('purpose', v)}>{l}</button>))}</div>

          <label htmlFor="mbti">MBTI <small>(선택)</small></label>
          <select id="mbti" value={f.mbti} onChange={set('mbti')}><option value="">선택 안 함</option>{MBTIS.map((m) => <option key={m}>{m}</option>)}</select>

          <label htmlFor="intro">한 줄 소개 <small>(선택, 60자)</small></label>
          <input id="intro" type="text" maxLength={60} placeholder="오늘의 한 잔, 좋아하는 것 등" value={f.intro} onChange={set('intro')} />
          <p className="muted" style={{ fontSize: '.82rem', marginTop: 8 }}>실명·전화번호·SNS 아이디는 적지 말아 주세요.</p>

          <button className="btn block" style={{ marginTop: 8 }} disabled={busy || !f.nickname || !f.birthYear} onClick={submit}>참여 시작</button>
        </div>
      )}

      {step === 'done' && (
        <div className="card center">
          <h2>입장 완료</h2>
          <p>다른 기기나 브라우저에서 이어하려면 아래 <b>복구 코드</b>가 필요해요. 화면을 캡처해 두세요.</p>
          <div className="stamp" style={{ width: 'auto', height: 'auto', padding: '16px 22px', margin: '8px auto' }}>
            <div className="tiny">RECOVERY</div>
            <div className="big" style={{ letterSpacing: '.12em' }}>{recovery}</div>
          </div>
          <button className="btn block" style={{ marginTop: 16 }} onClick={() => router.replace('/me')}>연애관 검사 하러 가기</button>
        </div>
      )}
    </main>
  );
}
