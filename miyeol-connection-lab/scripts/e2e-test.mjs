// 미열 인연연구소 통합 테스트 (실제 서버 + 실제 PostgreSQL 대상)
// 사용법: BASE=http://localhost:3100 ADMIN_USER=host ADMIN_PASSWORD=... DATABASE_URL=... ANON_DATABASE_URL=... node scripts/e2e-test.mjs
import postgres from 'postgres';

const BASE = process.env.BASE || 'http://localhost:3100';
const N = Number(process.env.N || 30);
let pass = 0, fail = 0;
const log = [];
function check(name, cond, info = '') {
  if (cond) { pass++; log.push(`PASS  ${name}`); }
  else { fail++; log.push(`FAIL  ${name} ${info}`); }
}

class Client {
  constructor(name) { this.name = name; this.cookies = {}; this.ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`; }
  async req(path, body, { method, origin, headers = {} } = {}) {
    const h = { ...headers, 'x-forwarded-for': this.ip };
    if (body !== undefined) h['content-type'] = 'application/json';
    if (origin) h.origin = origin;
    const c = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (c) h.cookie = c;
    const t0 = performance.now();
    const res = await fetch(BASE + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    const ms = performance.now() - t0;
    for (const sc of res.headers.getSetCookie()) {
      const [kv] = sc.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (v === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(sc)) delete this.cookies[k]; else this.cookies[k] = v;
    }
    let data = null; const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, ms };
  }
  act(body) { return this.req('/api/p/action', body); }
  state() { return this.req('/api/p/state'); }
}

const lat = [];
const admin = new Client('admin');
const A = (body) => admin.req(`/api/admin/events/${EV}/action`, body);
let EV;

async function main() {
  // ── 관리자 인증 ──
  const anon = new Client('anon');
  check('관리자 API 무단 접근 차단(쿠키 없음)', (await anon.req('/api/admin/events')).status === 401);
  check('관리자 페이지 무단 접근 시 로그인으로 리다이렉트', [302, 303, 307, 308].includes((await anon.req('/admin')).status));
  check('관리자 잘못된 비밀번호 거부', (await admin.req('/api/admin/login', { username: process.env.ADMIN_USER, password: 'wrong-password' })).status === 401);
  check('타 출처(Origin) POST 차단', (await admin.req('/api/admin/login', { username: 'x', password: 'y' }, { origin: 'https://evil.example' })).status === 403);
  const lg = await admin.req('/api/admin/login', { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD });
  check('관리자 로그인', lg.status === 200, JSON.stringify(lg.data));
  check('관리자 쿠키 HttpOnly 발급', !!admin.cookies.mcl_admin);

  // ── 회차 생성 ──
  const now = Date.now();
  const cr = await admin.req('/api/admin/events', { title: `E2E 테스트 ${new Date().toISOString().slice(11, 19)}`, venue: '미열 미아사거리점', startsAt: new Date(now).toISOString(), endsAt: new Date(now + 3 * 3600e3).toISOString(), isTest: true, maxPicks: 2, retentionDays: 1 });
  check('테스트 회차 생성', cr.status === 200, JSON.stringify(cr.data));
  EV = cr.data.id;
  let st = (await admin.req(`/api/admin/events/${EV}`)).data;
  const walk = st.codes.find((c) => c.kind === 'walkin').code;
  check('기본 밸런스 질문 10개 생성', st.questions.length === 10);

  // 준비 상태에서는 입장 불가
  const early = new Client('early');
  const er = await early.req('/api/p/code', { code: walk });
  check('준비(draft) 회차 입장 차단', er.status === 410, JSON.stringify(er.data));
  await A({ type: 'set_status', status: 'open' });

  // 예약 코드
  const rc = await A({ type: 'code_create', kind: 'reservation', count: 5, ttlMinutes: 300, label: '예약' });
  const resCodes = rc.data.codes;
  check('예약 코드 5개 발급', resCodes?.length === 5);

  const profile = (i, extra = {}) => ({
    code: walk, nickname: `연구원${i}`, birthYear: 1985 + (i % 15), gender: i % 2 ? 'female' : 'male', prefGender: i % 2 ? 'male' : 'female',
    prefAgeMin: null, prefAgeMax: null, mbti: ['INFP', 'ENTJ', 'ISTJ', 'ESFP'][i % 4], purpose: ['romance', 'friend', 'talk', 'open'][i % 4],
    intro: `안녕하세요 ${i}`, consents: { adult: true, privacy: true, hostView: true }, ...extra,
  });

  // ── 30명 동시 입장 ──
  const P = Array.from({ length: N }, (_, i) => new Client(`p${i}`));
  const regs = await Promise.all(P.map((c, i) => c.req('/api/p/register', profile(i, i < 3 ? { code: resCodes[i] } : {}))));
  regs.forEach((r) => lat.push(r.ms));
  check(`${N}명 동시 입장 전원 성공`, regs.every((r) => r.status === 200 && r.data.recoveryCode), regs.filter((r) => r.status !== 200).map((r) => JSON.stringify(r.data)).join(' | '));
  check('복구 코드 형식 XXXX-XXXX', /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(regs[0].data.recoveryCode || ''));

  // 같은 기기 재등록 → 기존 참가 유지(중복 생성 X)
  const again = await P[5].req('/api/p/register', profile(5, { nickname: '다른닉네임' }));
  check('이미 참가한 기기의 재입장은 기존 참가로 복귀', again.status === 200 && again.data.existing === true);

  // 닉네임 중복 (동시 5명이 같은 닉네임)
  const dupC = Array.from({ length: 5 }, (_, i) => new Client(`dup${i}`));
  const dups = await Promise.all(dupC.map((c) => c.req('/api/p/register', profile(100, { nickname: '같은닉네임' }))));
  check('동시 닉네임 중복 등록 시 정확히 1명만 성공', dups.filter((r) => r.status === 200).length === 1 && dups.filter((r) => r.status === 409).length === 4, dups.map((r) => r.status).join(','));
  await new Client('al').req('/api/p/register', profile(101, { nickname: 'Alice' }));
  const dupCase = await new Client('dc').req('/api/p/register', profile(102, { nickname: 'alice' }));
  check('대소문자 변형 닉네임도 중복 처리', dupCase.status === 409, String(dupCase.status));
  const spaced = await new Client('sp').req('/api/p/register', profile(103, { nickname: '연구원 1' }));
  check('공백 포함 닉네임 거부', spaced.status === 400);
  const nickChk = await new Client('nc').req('/api/p/code', { code: walk, nickname: '연구원2' });
  check('닉네임 사용 가능 여부 사전 확인', nickChk.status === 200 && nickChk.data.nicknameAvailable === false);

  // 예약 코드 재사용 방지
  const reuse = await new Client('reuse').req('/api/p/register', profile(200, { code: resCodes[0], nickname: '재사용시도' }));
  check('1회용 예약 코드 재사용 차단', reuse.status === 410, JSON.stringify(reuse.data));
  const rc2 = [new Client('r1'), new Client('r2')];
  const race = await Promise.all(rc2.map((c, i) => c.req('/api/p/register', profile(300 + i, { code: resCodes[4], nickname: `경쟁${i}` }))));
  check('같은 예약 코드 동시 사용 시 1명만 성공', race.filter((r) => r.status === 200).length === 1, race.map((r) => r.status).join(','));

  // 미성년자 차단
  const minor = await new Client('minor').req('/api/p/register', profile(400, { birthYear: new Date().getFullYear() - 18, nickname: '미성년' }));
  check('미성년자(연 나이 18세) 입장 차단', minor.status === 403);
  const adult19 = await new Client('a19').req('/api/p/register', profile(401, { birthYear: new Date().getFullYear() - 19, nickname: '연나이열아홉' }));
  check('연 나이 19세 입장 허용', adult19.status === 200);
  const noConsent = await new Client('nc2').req('/api/p/register', { ...profile(402, { nickname: '미동의' }), consents: { adult: true, privacy: true, hostView: false } });
  check('사회자 열람 미동의 시 입장 불가', noConsent.status === 400);

  // 잘못된 코드 / 만료 코드
  check('존재하지 않는 코드 거부', (await new Client('bad').req('/api/p/code', { code: 'ZZZZZZ' })).status === 404);
  const shortCode = await A({ type: 'code_create', kind: 'walkin', count: 1, ttlMinutes: 5, label: '만료테스트' });
  const sc = shortCode.data.codes[0];
  const db = postgres(process.env.DATABASE_URL, { prepare: false, max: 2, onnotice: () => {} });
  await db`update entry_codes set expires_at = now() - interval '1 minute' where code = ${sc}`;
  check('만료된 코드 거부', (await new Client('exp').req('/api/p/code', { code: sc })).status === 410);

  // ── 검사 ──
  const answers = (i) => Object.fromEntries(['t1', 't2', 't3', 'e1', 'e2', 'e3', 'd1', 'd2', 'd3', 'l1', 'l2', 'l3', 'v1', 'v2', 'v3'].map((k, j) => [k, ((i + j) % 5) + 1]));
  const qz = await Promise.all(P.map((c, i) => c.act({ type: 'quiz', answers: answers(i) })));
  check('30명 동시 검사 제출', qz.every((r) => r.status === 200));
  check('불완전 검사 거부', (await P[0].act({ type: 'quiz', answers: { t1: 3 } })).status === 400);
  const s0 = (await P[0].state()).data;
  check('인연 유형 카드 생성', !!s0.me.type?.name);
  check('추천 인연 계산(최대 5명)', Array.isArray(s0.recommendations) && s0.recommendations.length > 0 && s0.recommendations.length <= 5);
  check('응답 유사도 0~100 범위', s0.candidates.every((c) => c.similarity === null || (c.similarity >= 0 && c.similarity <= 100)));

  const v0 = (await P[8].state()).data.event.version;
  const un = await P[8].req(`/api/p/state?v=${v0}`);
  check('변경 없을 때 경량 응답(unchanged)', un.data.unchanged === true);

  // ── 비공개 데이터 노출 검사 ──
  const raw = JSON.stringify(s0);
  check('타인의 검사 응답(answers) 미노출', !s0.candidates.some((c) => 'answers' in c));
  check('타인의 출생연도 미노출(연령대만)', !s0.candidates.some((c) => 'birth_year' in c || 'birthYear' in c));
  check('타인의 선호 조건 미노출', !s0.candidates.some((c) => 'pref_gender' in c));
  check('토큰/해시 미노출', !raw.includes('token_hash') && !raw.includes('recovery_hash'));
  check('참가자 쿠키로 관리자 API 접근 차단', (await P[0].req(`/api/admin/events/${EV}`)).status === 401);
  check('참가자 쿠키로 관리자 액션 차단', (await P[0].req(`/api/admin/events/${EV}/action`, { type: 'set_status', status: 'closed' })).status === 401);

  // ── 첫인상 라운드 ──
  const pid = (i) => (s0.me.id && i === 0) ? s0.me.id : null;
  const ids = {};
  await Promise.all(P.map(async (c, i) => { ids[i] = (await c.state()).data.me.id; }));
  void pid;
  check('라운드 시작 전 선택 차단', (await P[0].act({ type: 'ballot', round: 'first', targets: [ids[1]], none: false })).status === 409);
  await A({ type: 'round', round: 'first', state: 'open' });
  const v1 = await Promise.all(P.map((c, i) => c.act({ type: 'ballot', round: 'first', targets: i % 7 === 0 ? [] : [ids[(i + 1) % N]], none: i % 7 === 0 })));
  v1.forEach((r) => lat.push(r.ms));
  check('30명 동시 첫인상 선택 저장', v1.every((r) => r.status === 200), v1.filter((r) => r.status !== 200).map((r) => JSON.stringify(r.data)).join('|'));
  check('최대 선택 인원 초과 거부', (await P[0].act({ type: 'ballot', round: 'first', targets: [ids[1], ids[2], ids[3]], none: false })).status === 400);
  check('자기 자신 선택 거부', (await P[0].act({ type: 'ballot', round: 'first', targets: [ids[0]], none: false })).status === 400);
  check('선택하지 않음 + 대상 동시 지정 거부', (await P[1].act({ type: 'ballot', round: 'first', targets: [ids[2]], none: true })).status === 400);
  // 변경 처리
  await P[1].act({ type: 'ballot', round: 'first', targets: [ids[3]], none: false });
  await P[1].act({ type: 'ballot', round: 'first', targets: [ids[3], ids[4]], none: false });
  // 같은 요청 연속 중복 전송 (더블탭)
  const dbl = await Promise.all([1, 2, 3].map(() => P[2].act({ type: 'ballot', round: 'first', targets: [ids[5]], none: false })));
  check('중복 전송(더블탭) 모두 정상 처리', dbl.every((r) => r.status === 200));
  st = (await admin.req(`/api/admin/events/${EV}`)).data;
  const b1 = st.rounds.first.ballots.find((b) => b.voter_id === ids[1]);
  check('선택 변경 시 최신값으로 갱신(1인 1표 유지)', b1.targets.length === 2 && b1.targets.includes(ids[4]) && st.rounds.first.ballots.filter((b) => b.voter_id === ids[1]).length === 1);
  check('변경 이력 기록(3회)', st.history.filter((h) => h.voter_id === ids[1] && h.round === 'first').length === 3);
  check('제출 수 = 30', st.rounds.first.ballots.length === N);
  await A({ type: 'round', round: 'first', state: 'closed' });
  check('마감 후 선택 차단', (await P[3].act({ type: 'ballot', round: 'first', targets: [ids[4]], none: false })).status === 409);

  // 미응답자 확인
  await A({ type: 'round', round: 'middle', state: 'open' });
  await Promise.all(P.slice(0, 20).map((c, i) => c.act({ type: 'ballot', round: 'middle', targets: [ids[(i + 2) % N]], none: false })));
  st = (await admin.req(`/api/admin/events/${EV}`)).data;
  const extraActive = st.participants.filter((p) => p.status === 'active').length - N;
  check('중간 라운드 미응답자 = 10 + 추가입장자', st.rounds.middle.nonResponders.length === 10 + extraActive, `${st.rounds.middle.nonResponders.length} vs ${10 + extraActive}`);

  // ── 중간 입장 / 퇴장 ──
  const late = new Client('late');
  const lr = await late.req('/api/p/register', profile(500, { nickname: '늦게온연구원' }));
  check('진행 중 중간 입장', lr.status === 200);
  const lateId = (await late.state()).data.me.id;
  check('중간 입장자가 다른 참가자 후보에 즉시 노출', (await P[0].state()).data.candidates.some((c) => c.id === lateId));
  await P[29].act({ type: 'leave' });
  check('퇴장자는 후보 목록에서 제외', !(await P[0].state()).data.candidates.some((c) => c.id === ids[29]));
  check('퇴장 상태에서는 선택 불가', (await P[29].act({ type: 'ballot', round: 'middle', targets: [ids[0]], none: false })).status === 409);
  check('퇴장자 선택 시도 거부', (await P[0].act({ type: 'ballot', round: 'middle', targets: [ids[29]], none: false })).status === 409);
  await P[29].act({ type: 'return' });
  check('복귀 후 다시 후보에 노출', (await P[0].state()).data.candidates.some((c) => c.id === ids[29]));
  await A({ type: 'round', round: 'middle', state: 'closed' });

  // ── 밸런스 게임 ──
  const q = st.questions[0];
  check('게임 시작 전 투표 차단', (await P[0].act({ type: 'balance', questionId: q.id, choice: 'a' })).status === 409);
  await A({ type: 'question_open', id: q.id });
  await Promise.all(P.map((c, i) => c.act({ type: 'balance', questionId: q.id, choice: i < 18 ? 'a' : 'b' })));
  await P[0].act({ type: 'balance', questionId: q.id, choice: 'b' }); // 변경
  const g = (await P[5].state()).data.balance;
  check('실시간 집계 정확 (A17/B13, 변경 반영)', g.tally.a === 17 && g.tally.b === 13, JSON.stringify(g.tally));
  check('집계에 개인별 선택 미노출', !JSON.stringify(g).includes(ids[0]));
  await A({ type: 'question_close', id: q.id });
  check('마감 후 투표 차단', (await P[1].act({ type: 'balance', questionId: q.id, choice: 'b' })).status === 409);

  // ── 우체국 ──
  const L = await P[0].act({ type: 'letter', to: ids[1], body: '오늘 웃음소리가 좋았어요', anonymous: true });
  check('익명 편지 전송', L.status === 200);
  const in1 = (await P[1].state()).data.letters.inbox;
  check('수신자에게 익명 편지 도착(발신자 비공개)', in1.length === 1 && in1[0].from === null);
  check('익명 편지에 발신자 id 미포함', !JSON.stringify(in1).includes(ids[0]));
  await P[0].act({ type: 'letter', to: ids[2], body: '2', anonymous: false });
  await P[0].act({ type: 'letter', to: ids[3], body: '3', anonymous: false });
  check('편지 수 제한(3통)', (await P[0].act({ type: 'letter', to: ids[4], body: '4', anonymous: false })).status === 409);
  check('남의 편지 읽음 처리 불가(무시됨)', (await P[5].act({ type: 'letter_read', id: in1[0].id })).status === 200 && !(await P[1].state()).data.letters.inbox[0].readAt);

  // ── 최종 라운드: 상호 매칭 정확성 ──
  await A({ type: 'round', round: 'final', state: 'open' });
  // 랜덤 선택 생성 후 기대 상호 쌍 직접 계산
  const picks = {};
  for (let i = 0; i < N; i++) {
    const r = Math.random();
    if (r < 0.15) { picks[i] = []; continue; }
    const k = r < 0.6 ? 1 : 2; const s = new Set();
    while (s.size < k) { const j = Math.floor(Math.random() * N); if (j !== i) s.add(j); }
    picks[i] = [...s];
  }
  // 확실한 상호 쌍 몇 개 보장
  picks[10] = [11]; picks[11] = [10]; picks[12] = [13, 14]; picks[13] = [12];
  const vf = await Promise.all(P.map((c, i) => c.act({ type: 'ballot', round: 'final', targets: picks[i].map((j) => ids[j]), none: picks[i].length === 0 })));
  check('최종 선택 30명 동시 저장', vf.every((r) => r.status === 200), vf.filter((r) => r.status !== 200).map((r) => JSON.stringify(r.data)).join('|'));
  const expected = new Set();
  for (let i = 0; i < N; i++) for (const j of picks[i]) if (picks[j]?.includes(i)) expected.add([ids[i], ids[j]].sort().join('|'));
  st = (await admin.req(`/api/admin/events/${EV}`)).data;
  const got = new Set(st.rounds.final.mutual.map((p) => [...p].sort().join('|')));
  check(`관리자 상호 호감 자동 계산 정확 (기대 ${expected.size}쌍)`, got.size === expected.size && [...expected].every((x) => got.has(x)));
  check('결과 공개 전 참가자 결과 비공개', (await P[10].state()).data.results === null);
  await A({ type: 'round', round: 'final', state: 'closed' });
  await A({ type: 'reveal', at: new Date(Date.now() + 3600e3).toISOString() });
  check('공개 예약 시각 전 비공개', (await P[10].state()).data.results === null);
  await A({ type: 'reveal', at: new Date().toISOString() });
  const states = await Promise.all(P.map((c) => c.state()));
  let allOk = true;
  states.forEach((s, i) => {
    const mine = new Set(s.data.results.matches.map((m) => m.id));
    const exp = new Set([...expected].filter((x) => x.split('|').includes(ids[i])).map((x) => x.split('|').find((y) => y !== ids[i])));
    if (mine.size !== exp.size || [...exp].some((x) => !mine.has(x))) allOk = false;
  });
  check('참가자별 상호 호감 결과 정확 (30명 전원)', allOk);
  check('결과에 타인의 선택 정보 미노출', !JSON.stringify(states[12].data.results).includes('targets'));

  // ── 연락처 교환 / 애프터 ──
  const r10 = await P[10].act({ type: 'contact', targetId: ids[11], contact: '010-0000-1111' });
  check('상호 호감 상대에게 연락처 공유 동의', r10.status === 200);
  check('한쪽만 동의 시 상대 연락처 비공개', (await P[11].state()).data.results.matches[0].theirContact === null);
  await P[11].act({ type: 'contact', targetId: ids[10], contact: 'kakao:test11' });
  const m10 = (await P[10].state()).data.results.matches.find((m) => m.id === ids[11]);
  check('양쪽 동의 시 연락처 교환 성사', m10.theirContact === 'kakao:test11');
  const nonMutual = [...Array(N).keys()].find((j) => j !== 10 && !expected.has([ids[10], ids[j]].sort().join('|')));
  check('상호 호감 아닌 상대에게 연락처 공유 거부', (await P[10].act({ type: 'contact', targetId: ids[nonMutual], contact: 'xx' })).status === 403);
  st = (await admin.req(`/api/admin/events/${EV}`)).data;
  check('관리자 화면에도 연락처 내용 미노출', !JSON.stringify(st).includes('kakao:test11') && !JSON.stringify(st).includes('010-0000-1111'));
  const [enc] = await db`select contact_enc from contact_consents limit 1`;
  check('DB에 연락처 암호화 저장', enc && !enc.contact_enc.includes('010') && enc.contact_enc.startsWith('v1.'));
  await P[10].act({ type: 'after', targetId: ids[11], message: '다음 주에 한 잔 더?' });
  const ar = (await P[11].state()).data.results.matches[0].afterReceived;
  check('애프터 신청 도착', ar?.status === 'pending' && ar.message);
  check('남의 애프터에 응답 불가', (await P[12].act({ type: 'after_respond', id: ar.id, accept: true })).status === 404);
  await P[11].act({ type: 'after_respond', id: ar.id, accept: true });
  check('애프터 수락 반영', (await P[10].state()).data.results.matches[0].afterSent.status === 'accepted');

  // ── 신고 / 차단 ──
  check('신고 접수', (await P[5].act({ type: 'report', targetId: ids[6], reason: 'harassment', detail: '테스트' })).status === 200);
  await P[12].act({ type: 'block', targetId: ids[13] });
  const s12 = (await P[12].state()).data;
  check('차단 후 상대가 후보에서 사라짐', !s12.candidates.some((c) => c.id === ids[13]));
  check('차단된 쪽에서도 차단자가 보이지 않음', !(await P[13].state()).data.candidates.some((c) => c.id === ids[12]));
  check('차단 시 상호 결과에서 제외', !s12.results.matches.some((m) => m.id === ids[13]));
  const [bb] = await db`select count(*)::int n from ballots where voter_id = ${ids[12]} and ${ids[13]}::uuid = any(targets)`;
  check('차단 시 차단 대상을 향한 선택 정리', bb.n === 0);

  // ── 다른 회차 데이터 접근 차단 ──
  const cr2 = await admin.req('/api/admin/events', { title: 'E2E 다른 회차', venue: 'x', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 3600e3).toISOString(), isTest: true, maxPicks: 1, retentionDays: 0 });
  const EV2 = cr2.data.id;
  await admin.req(`/api/admin/events/${EV2}/action`, { type: 'set_status', status: 'open' });
  const st2 = (await admin.req(`/api/admin/events/${EV2}`)).data;
  const other = new Client('other');
  await other.req('/api/p/register', { ...profile(600, { nickname: '다른회차사람' }), code: st2.codes[0].code });
  const otherId = (await other.state()).data.me.id;
  check('다른 회차 참가자에게 편지 전송 차단', (await P[3].act({ type: 'letter', to: otherId, body: 'x', anonymous: true })).status === 404);
  check('다른 회차 참가자 차단/신고 불가', (await P[3].act({ type: 'block', targetId: otherId })).status === 404);
  check('다른 회차 후보 목록 분리', !(await other.state()).data.candidates.some((c) => Object.values(ids).includes(c.id)));
  await admin.req(`/api/admin/events/${EV2}/action`, { type: 'delete_test_event' });

  // ── 재접속 / 복구 ──
  const fresh = new Client('newphone');
  const rcv = await fresh.req('/api/p/recover', { nickname: '연구원7', recoveryCode: regs[7].data.recoveryCode });
  check('복구 코드로 새 기기 이어하기', rcv.status === 200 && (await fresh.state()).data.me.nickname === '연구원7');
  check('복구 후 이전 기기 세션 무효화', (await P[7].state()).status === 401);
  check('잘못된 복구 코드 거부', (await new Client('x').req('/api/p/recover', { nickname: '연구원8', recoveryCode: 'AAAA-AAAA' })).status === 404);

  // ── 참여 철회 ──
  const w = await P[20].act({ type: 'withdraw' });
  check('참여 철회', w.status === 200);
  check('철회 후 세션 무효', (await P[20].state()).status === 401);
  const [wrow] = await db`select nickname, answers, birth_year, gender from participants where id = ${ids[20]}`;
  check('철회 시 개인 데이터 즉시 삭제', wrow.nickname === '철회한 참가자' && wrow.answers === null && wrow.birth_year === null);
  const [wb] = await db`select count(*)::int n from ballots where voter_id = ${ids[20]}`;
  check('철회 시 호감 선택 삭제', wb.n === 0);
  const [wt] = await db`select count(*)::int n from ballots where ${ids[20]}::uuid = any(targets)`;
  check('철회자를 향한 선택도 정리', wt.n === 0);

  // ── 관리자 제재 ──
  await A({ type: 'participant_update', id: ids[25], status: 'banned' });
  check('참여 제한된 참가자 접속 차단', (await P[25].state()).status === 401);

  // ── DB 레벨 RLS / 권한 ──
  if (process.env.ANON_DATABASE_URL) {
    const anonDb = postgres(process.env.ANON_DATABASE_URL, { prepare: false, max: 1, onnotice: () => {} });
    for (const tbl of ['participants', 'ballots', 'letters', 'contact_consents', 'admins']) {
      let denied = false;
      try { await anonDb.unsafe(`select * from ${tbl} limit 1`); } catch (e) { denied = /permission denied/.test(e.message); }
      check(`DB anon 역할 ${tbl} 읽기 차단`, denied);
    }
    let insDenied = false;
    try { await anonDb.unsafe(`insert into ballots (voter_id, event_id, round) values (gen_random_uuid(), gen_random_uuid(), 'first')`); } catch (e) { insDenied = /permission denied/.test(e.message); }
    check('DB anon 역할 쓰기 차단', insDenied);
    await anonDb.end();
  }
  const [rls] = await db`select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity`;
  check('모든 테이블 RLS 활성화', rls.n === 0);

  // ── 크론 ──
  check('크론 엔드포인트 비밀키 없이 차단', (await new Client('c').req('/api/cron/purge')).status === 401);

  // ── 회차 종료 / 재접속 / 자동 삭제 ──
  await A({ type: 'set_status', status: 'closed' });
  check('종료 후 신규 입장 차단', (await new Client('after').req('/api/p/register', profile(700, { nickname: '종료후' }))).status === 410);
  const s10 = await P[10].state();
  check('종료 후 재접속 시 결과·연락처 유지', s10.status === 200 && s10.data.results.matches.some((m) => m.theirContact === 'kakao:test11'));
  check('종료 후 선택/편지 차단', (await P[10].act({ type: 'letter', to: ids[11], body: 'x', anonymous: true })).status === 409);
  st = (await admin.req(`/api/admin/events/${EV}`)).data;
  check('종료 시 통계 스냅샷 저장', !!st.event.stats_snapshot?.total);
  await db`update events set purge_after = now() - interval '1 second' where id = ${EV}`;
  const cron = await new Client('c').req('/api/cron/purge', undefined, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  check('크론 자동 삭제 실행', cron.status === 200 && cron.data.purgedEvents >= 1, JSON.stringify(cron.data));
  const [pc] = await db`select count(*)::int n from participants where event_id = ${EV}`;
  const [ev] = await db`select status, stats_snapshot from events where id = ${EV}`;
  check('보관기간 경과 후 참가자 데이터 삭제', pc.n === 0 && ev.status === 'purged');
  check('삭제 후에도 익명 통계 유지', ev.stats_snapshot?.total >= N);
  check('삭제 후 참가자 접속 시 참가 정보 없음', (await P[10].state()).status === 401);

  // ── 입장 코드 무차별 대입 제한 ──
  const brute = new Client('brute');
  let limited = false;
  for (let i = 0; i < 40; i++) { const r = await brute.req('/api/p/code', { code: `QQQQ${String(i).padStart(2, '0')}` }); if (r.status === 429) { limited = true; break; } }
  check('입장 코드 무차별 대입 제한(429)', limited);

  await db.end();
  lat.sort((a, b) => a - b);
  const p = (x) => lat[Math.min(lat.length - 1, Math.floor(lat.length * x))].toFixed(0);
  console.log(log.join('\n'));
  console.log(`\n동시 요청 지연(ms): p50=${p(0.5)} p95=${p(0.95)} max=${lat[lat.length - 1].toFixed(0)} (n=${lat.length})`);
  console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(log.join('\n')); console.error(e); process.exit(2); });
