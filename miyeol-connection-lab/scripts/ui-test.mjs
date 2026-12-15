// 브라우저 UI 테스트 (Playwright, iPhone/Android/iPad 에뮬레이션) + 스크린샷
// 사용법: BASE=... ADMIN_USER=... ADMIN_PASSWORD=... node scripts/ui-test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = process.env.OUT || 'docs/screenshots';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const log = [];
const check = (n, c, i = '') => { if (c) { pass++; log.push(`PASS  ${n}`); } else { fail++; log.push(`FAIL  ${n} ${i}`); } };
const consoleErrors = [];

const browser = await chromium.launch();
async function ctx(device) {
  const c = await browser.newContext({ ...devices[device], locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const p = await c.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(`${device}: ${m.text()}`); });
  p.on('pageerror', (e) => consoleErrors.push(`${device} pageerror: ${e.message}`));
  return { c, p };
}
const noOverflow = async (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const shot = (p, name) => p.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });

// ── 관리자 (iPad) ──
const ad = await ctx('iPad Pro 11 landscape');
await ad.p.goto(`${BASE}/admin`);
check('관리자 미로그인 시 로그인 화면으로 이동', ad.p.url().includes('/admin/login'));
await ad.p.fill('#u', process.env.ADMIN_USER);
await ad.p.fill('#p', process.env.ADMIN_PASSWORD);
await ad.p.click('button:has-text("로그인")');
await ad.p.waitForURL(`${BASE}/admin`);
await ad.p.fill('input[type=text] >> nth=0', 'UI 테스트 회차');
await ad.p.locator('label.check:has-text("테스트 회차") input').check();
await ad.p.click('button:has-text("회차 생성")');
await ad.p.waitForURL(/\/admin\/events\//);
const EV = ad.p.url().split('/').pop();
check('관리자 UI로 회차 생성', /^[0-9a-f-]{36}$/.test(EV));
await ad.p.click('button:has-text("회차 설정")');
await ad.p.click('button:has-text("회차 시작")');
await ad.p.waitForSelector('text=진행 중');
const api = (b) => ad.p.request.post(`${BASE}/api/admin/events/${EV}/action`, { data: b, headers: { origin: BASE } });
const st = await (await ad.p.request.get(`${BASE}/api/admin/events/${EV}`)).json();
const code = st.codes.find((c) => c.kind === 'walkin').code;

// ── 참가자 A (iPhone 13) : QR 링크로 입장 ──
async function join(device, nick, gender, pref, shotPrefix) {
  const { c, p } = await ctx(device);
  await p.goto(`${BASE}/join?code=${code}`);
  await p.waitForSelector('text=동의하고 계속');
  if (shotPrefix) await shot(p, `${shotPrefix}-01-consent`);
  for (const cb of await p.$$('input[type=checkbox]')) await cb.check();
  await p.click('button:has-text("동의하고 계속")');
  await p.fill('#nick', nick);
  await p.fill('#by', '1995');
  await p.click(`.chips >> nth=0 >> text=${gender}`);
  await p.click(`.chips >> nth=1 >> text=${pref}`);
  await p.click('text=설레는 인연');
  await p.selectOption('#mbti', 'INFP');
  await p.fill('#intro', '하이볼 좋아해요');
  if (shotPrefix) await shot(p, `${shotPrefix}-02-profile`);
  await p.click('button:has-text("참여 시작")');
  await p.waitForSelector('text=입장 완료');
  if (shotPrefix) await shot(p, `${shotPrefix}-03-recovery`);
  await p.click('text=연애관 검사 하러 가기');
  await p.waitForSelector('text=연애관 · 생활패턴 검사');
  const qs = await p.$$('.likert');
  for (let i = 0; i < qs.length; i++) await (await qs[i].$$('button'))[(i * 3) % 5].click();
  if (shotPrefix) await shot(p, `${shotPrefix}-04-quiz`);
  await p.click('button:has-text("결과 카드 받기")');
  await p.waitForSelector('text=미열 인연 유형');
  if (shotPrefix) await shot(p, `${shotPrefix}-05-home-typecard`);
  return { c, p };
}
const A = await join('iPhone 13', '하이볼', '여성', '남성', 'ios');
check('iOS: 입장→동의→프로필→검사→유형카드 완료', await A.p.isVisible('text=미열 인연 유형'));
check('iOS: 가로 스크롤 없음', await noOverflow(A.p));
const B = await join('Pixel 7', '위스키', '남성', '여성', 'android');
check('Android: 입장→검사→유형카드 완료', await B.p.isVisible('text=미열 인연 유형'));
check('Android: 가로 스크롤 없음', await noOverflow(B.p));

// 닉네임 중복 UI
const D = await ctx('iPhone SE');
await D.p.goto(`${BASE}/join?code=${code}`);
await D.p.waitForSelector('text=동의하고 계속');
for (const cb of await D.p.$$('input[type=checkbox]')) await cb.check();
await D.p.click('button:has-text("동의하고 계속")');
await D.p.fill('#nick', '하이볼');
await D.p.click('button:has-text("확인")');
await D.p.waitForSelector('text=이미 사용 중인 닉네임이에요');
check('닉네임 중복 실시간 안내(UI)', true);
check('iPhone SE(작은 화면) 가로 스크롤 없음', await noOverflow(D.p));
await shot(D.p, 'ios-se-duplicate-nickname');

// ── 첫인상 라운드: 실시간 반영 ──
await api({ type: 'round', round: 'first', state: 'open' });
await A.p.waitForSelector('text=첫인상 호감 선택이 열렸어요', { timeout: 10000 });
check('라운드 시작이 참가자 화면에 자동 반영(새로고침 없이)', true);
await A.p.click('nav >> text=호감');
await A.p.click('.person:has-text("위스키")');
await A.p.click('button:has-text("선택 저장")');
await A.p.waitForSelector('text=선택을 저장했어요');
await shot(A.p, 'ios-06-heart-first');
check('iOS: 호감 탭 가로 스크롤 없음', await noOverflow(A.p));
check('iOS: 첫인상 선택 저장', true);
await B.p.click('nav >> text=호감');
await B.p.click('.person:has-text("선택하지 않음")');
await B.p.click('button:has-text("선택 저장")');
await B.p.waitForSelector('text=저장된 선택: 선택하지 않음');
check('Android: "선택하지 않음" 저장', true);
await shot(B.p, 'android-06-heart-none');
check('Android: 호감 탭 가로 스크롤 없음', await noOverflow(B.p));
for (const t of ['우체국', '게임', '결과', '더보기', '홈']) { await D.p.goto('about:blank'); await A.p.click(`nav >> text=${t}`); await A.p.waitForTimeout(200);
  if (!(await noOverflow(A.p))) check(`iOS: ${t} 탭 가로 스크롤 없음`, false); }
check('iOS: 모든 탭 가로 스크롤 없음', true);

// ── 연결 끊김 / 복구 ──
await A.c.setOffline(true);
await A.p.waitForSelector('.offline', { timeout: 10000 });
check('연결 끊김 배너 표시', true);
await shot(A.p, 'ios-07-offline');
await api({ type: 'question_open', id: st.questions[0].id });
await A.c.setOffline(false);
await A.p.waitForSelector('.offline', { state: 'detached', timeout: 10000 });
await A.p.click('nav >> text=홈');
await A.p.waitForSelector('text=밸런스게임 진행 중', { timeout: 10000 });
check('연결 복구 시 끊긴 동안의 변경(게임 시작) 자동 반영', true);

// ── 새로고침/재접속 시 상태 복구 ──
await A.p.reload();
await A.p.waitForSelector('text=하이볼');
check('새로고침 후 참가 상태 복구', await A.p.isVisible('text=미열 인연 유형'));
await A.p.goto(`${BASE}/`);
await A.p.click('text=이미 참여 중이에요');
await A.p.waitForSelector('text=미열 인연 유형');
check('브라우저 재방문 시 참가 상태 복구', true);

// ── 밸런스게임 ──
await B.p.click('nav >> text=게임');
await B.p.click(`.person:has-text("${st.questions[0].option_a}")`);
await B.p.waitForSelector('text=총 1명 참여');
await A.p.click('nav >> text=게임');
await A.p.waitForSelector('text=총 1명 참여', { timeout: 10000 });
check('다른 기기 투표가 실시간 집계에 반영', true);
await A.p.click(`.person:has-text("${st.questions[0].option_b}")`);
await A.p.waitForSelector('text=총 2명 참여');
await shot(A.p, 'ios-08-balance');

// ── 우체국 ──
await A.p.click('nav >> text=우체국');
await A.p.selectOption('#to', { label: '위스키' });
await A.p.fill('#body', '오늘 웃음소리가 참 좋았어요.');
await A.p.click('button:has-text("편지 부치기")');
await A.p.waitForSelector('text=편지를 부쳤어요');
await B.p.click('nav >> text=우체국');
await B.p.waitForSelector('text=새 편지가 도착했어요', { timeout: 10000 });
await B.p.click('text=새 편지가 도착했어요');
await B.p.waitForSelector('text=From. 익명의 누군가');
check('익명 편지 수신(발신자 비공개)', true);
await shot(B.p, 'android-07-letter');

// ── 미션 ──
await api({ type: 'mission_random' });
await B.p.click('nav >> text=홈');
await B.p.waitForSelector('text=나의 대화 미션', { timeout: 10000 });
check('사회자 미션이 참가자에게 전달', true);

// ── 최종 + 결과 공개 + 연락처 교환 ──
await api({ type: 'round', round: 'first', state: 'closed' });
await api({ type: 'round', round: 'final', state: 'open' });
for (const [P, other] of [[A.p, '위스키'], [B.p, '하이볼']]) {
  await P.click('nav >> text=호감');
  await P.waitForSelector('text=최종 호감 선택');
  await P.click(`.person:has-text("${other}")`);
  await P.click('button:has-text("선택 저장")');
  await P.waitForSelector('text=선택을 저장했어요');
}
await api({ type: 'round', round: 'final', state: 'closed' });
await api({ type: 'reveal', at: new Date().toISOString() });
await A.p.click('nav >> text=결과');
await A.p.waitForSelector('text=상호 호감 1건', { timeout: 10000 });
check('결과 공개 즉시 상호 호감 표시', true);
await A.p.fill('input[placeholder="전화번호, 카카오톡 ID 등"]', 'kakao: highball_95');
await A.p.click('button:has-text("동의")');
await A.p.waitForSelector('text=상대의 동의를 기다리는 중');
await B.p.click('nav >> text=결과');
await B.p.waitForSelector('text=상호 호감 1건', { timeout: 10000 });
await B.p.fill('input[placeholder="전화번호, 카카오톡 ID 등"]', 'kakao: whisky_95');
await B.p.click('button:has-text("동의")');
await B.p.waitForSelector('text=kakao: highball_95');
await A.p.waitForSelector('text=kakao: whisky_95', { timeout: 10000 });
check('양측 동의 후 연락처 교환(UI)', true);
await shot(A.p, 'ios-09-result-contact');

// ── 관리자 화면 스크린샷 ──
await ad.p.click('button:has-text("실시간 현황")');
await ad.p.waitForSelector('text=하이볼');
await shot(ad.p, 'admin-01-live');
await ad.p.click('button:has-text("관계도")');
await ad.p.click('.chips >> text=최종');
await shot(ad.p, 'admin-02-graph');
await ad.p.click('button:has-text("호감 선택")');
await shot(ad.p, 'admin-03-hearts');
await ad.p.click('button:has-text("입장 코드")');
await shot(ad.p, 'admin-04-codes');
await ad.p.click('button:has-text("통계")');
await shot(ad.p, 'admin-05-stats');
const disp = await ad.c.newPage();
await disp.setViewportSize({ width: 1600, height: 900 });
await disp.goto(`${BASE}/admin/events/${EV}/display`);
await disp.waitForSelector('text=미열 인연연구소');
await disp.screenshot({ path: `${OUT}/admin-06-display.png` });

// 참가자가 관리자 페이지 접근
await A.p.goto(`${BASE}/admin/events/${EV}`);
check('참가자 기기에서 관리자 페이지 접근 시 로그인으로 차단', A.p.url().includes('/admin/login'));

// 포스터 PDF (샘플)
const poster = await ad.c.newPage();
await poster.goto(`${BASE}/admin/poster`);
await poster.waitForLoadState('networkidle');
await poster.pdf({ path: `${OUT}/../qr-poster-sample.pdf`, format: 'A4', printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
await poster.setViewportSize({ width: 900, height: 1250 });
await poster.screenshot({ path: `${OUT}/poster.png`, fullPage: true });

check('브라우저 콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.join(' | '));
await api({ type: 'delete_test_event' });
await browser.close();
console.log(log.join('\n'));
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
