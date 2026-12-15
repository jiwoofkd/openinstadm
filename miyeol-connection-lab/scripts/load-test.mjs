// 지속 부하 테스트: N명이 4초 간격으로 상태를 폴링하면서 투표/게임/편지를 계속 수행
// 사용법: BASE=... ADMIN_USER=... ADMIN_PASSWORD=... N=30 DURATION=60 node scripts/load-test.mjs
const BASE = process.env.BASE || 'http://localhost:3100';
const N = Number(process.env.N || 30);
const DURATION = Number(process.env.DURATION || 60) * 1000;

class C {
  constructor(i) { this.cookies = {}; this.ip = `10.9.${i % 250}.${Math.floor(i / 250) + 1}`; }
  async req(path, body) {
    const h = { 'x-forwarded-for': this.ip };
    if (body) h['content-type'] = 'application/json';
    const c = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (c) h.cookie = c;
    const t = performance.now();
    const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
    for (const sc of r.headers.getSetCookie()) { const [kv] = sc.split(';'); const i = kv.indexOf('='); this.cookies[kv.slice(0, i)] = kv.slice(i + 1); }
    const data = await r.json().catch(() => null);
    return { status: r.status, data, ms: performance.now() - t };
  }
}
const stats = { req: 0, err: 0, ms: [], byType: {} };
function rec(type, r) {
  stats.req++; stats.ms.push(r.ms);
  stats.byType[type] ??= { n: 0, err: 0 }; stats.byType[type].n++;
  if (r.status >= 500 || r.status === 0) { stats.err++; stats.byType[type].err++; }
}
const admin = new C(9999);
await admin.req('/api/admin/login', { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD });
const ev = (await admin.req('/api/admin/events', { title: `부하테스트 N=${N}`, venue: '미열', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 3600e3).toISOString(), isTest: true, maxPicks: 2, retentionDays: 0 })).data.id;
const A = (b) => admin.req(`/api/admin/events/${ev}/action`, b);
await A({ type: 'set_status', status: 'open' });
const st = (await admin.req(`/api/admin/events/${ev}`)).data;
const code = st.codes[0].code;
const ps = Array.from({ length: N }, (_, i) => new C(i));
const regs = await Promise.all(ps.map((c, i) => c.req('/api/p/register', { code, nickname: `부하${i}`, birthYear: 1990, gender: i % 2 ? 'female' : 'male', prefGender: 'any', prefAgeMin: null, prefAgeMax: null, mbti: null, purpose: 'open', intro: null, consents: { adult: true, privacy: true, hostView: true } })));
regs.forEach((r) => rec('register', r));
const ans = Object.fromEntries(['t1','t2','t3','e1','e2','e3','d1','d2','d3','l1','l2','l3','v1','v2','v3'].map((k) => [k, 3]));
(await Promise.all(ps.map((c) => c.req('/api/p/action', { type: 'quiz', answers: ans })))).forEach((r) => rec('quiz', r));
const ids = await Promise.all(ps.map(async (c) => (await c.req('/api/p/state')).data.me.id));
await A({ type: 'round', round: 'first', state: 'open' });
await A({ type: 'question_open', id: st.questions[0].id });

const end = Date.now() + DURATION;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function participant(i) {
  const c = ps[i]; let v = 0;
  while (Date.now() < end) {
    const r = await c.req(`/api/p/state?v=${v}`); rec('state', r);
    if (r.data?.event) v = r.data.event.version;
    const x = Math.random();
    if (x < 0.15) rec('ballot', await c.req('/api/p/action', { type: 'ballot', round: 'first', targets: [ids[(i + 1 + Math.floor(Math.random() * (N - 1))) % N]], none: false }));
    else if (x < 0.3) rec('balance', await c.req('/api/p/action', { type: 'balance', questionId: st.questions[0].id, choice: Math.random() < 0.5 ? 'a' : 'b' }));
    await sleep(3000 + Math.random() * 2000);
  }
}
async function host() {
  let k = 1;
  while (Date.now() < end) {
    rec('admin_state', await admin.req(`/api/admin/events/${ev}`));
    if (Math.random() < 0.1 && k < st.questions.length) rec('admin_action', await A({ type: 'question_open', id: st.questions[k++].id }));
    await sleep(3000);
  }
}
const t0 = Date.now();
await Promise.all([...ps.map((_, i) => participant(i)), host()]);
const s = stats.ms.sort((a, b) => a - b);
const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(0);
console.log(JSON.stringify({ participants: N, seconds: Math.round((Date.now() - t0) / 1000), requests: stats.req, rps: +(stats.req / ((Date.now() - t0) / 1000)).toFixed(1), serverErrors: stats.err, p50: +q(0.5), p95: +q(0.95), p99: +q(0.99), max: +s[s.length - 1].toFixed(0), byType: stats.byType }, null, 1));
await A({ type: 'delete_test_event' });
