'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { api, ClientError } from '@/lib/client';

export default function Recover() {
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [rc, setRc] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { await api('/api/p/recover', { nickname, recoveryCode: rc }); router.replace('/me'); }
    catch (e) { setErr((e as ClientError).message); } finally { setBusy(false); }
  }
  return (
    <main className="wrap">
      <Brand small />
      <div className="card">
        <h2>참가 이어하기</h2>
        <p className="muted">입장 직후 받은 복구 코드와 닉네임을 입력하면 이 기기로 참가 상태가 옮겨집니다. 이전 기기는 자동으로 로그아웃돼요.</p>
        {err && <div className="err">{err}</div>}
        <label htmlFor="n">닉네임</label>
        <input id="n" type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        <label htmlFor="r">복구 코드</label>
        <input id="r" type="text" className="code-input" style={{ fontSize: '1.2rem' }} value={rc} onChange={(e) => setRc(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" />
        <div style={{ height: 12 }} />
        <button className="btn block" disabled={busy || !nickname || rc.length < 9} onClick={go}>이어하기</button>
        <p className="muted" style={{ marginTop: 12, fontSize: '.85rem' }}>복구 코드를 잃어버렸다면 사회자에게 문의해 주세요. 새 닉네임으로 다시 입장할 수 있습니다.</p>
      </div>
    </main>
  );
}
