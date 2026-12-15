'use client';
import { useState } from 'react';
import { Brand } from '@/components/Brand';
import { api, ClientError } from '@/lib/client';

export default function AdminLogin() {
  const [u, setU] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/api/admin/login', { username: u, password: pw }); window.location.href = '/admin'; }
    catch (x) { setErr((x as ClientError).message); } finally { setBusy(false); }
  }
  return (
    <main className="wrap">
      <Brand small />
      <form className="card" onSubmit={go}>
        <h2>사회자 로그인</h2>
        {err && <div className="err">{err}</div>}
        <label htmlFor="u">아이디</label>
        <input id="u" type="text" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} />
        <label htmlFor="p">비밀번호</label>
        <input id="p" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <div style={{ height: 14 }} />
        <button className="btn block" disabled={busy || !u || !pw}>로그인</button>
      </form>
    </main>
  );
}
