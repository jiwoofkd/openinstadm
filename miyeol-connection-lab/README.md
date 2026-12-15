# 미열 인연연구소 · MIYEOL CONNECTION LAB

> 미열에 방문해야만 알 수 있는 인연.

혼술바 **미열 미아사거리점**에서 여러 참가자가 동시에 쓰는 소셜링 웹서비스입니다.
기존 미열 포춘쿠키 사이트와 코드·DB·도메인이 완전히 분리된 독립 앱입니다.

| 구분 | 주소(배포 후) | 설명 |
|---|---|---|
| 참가자 | `/` → `/join` → `/me` | 입장 코드 인증, 프로필, 검사, 호감 선택, 우체국, 게임, 결과 |
| 사회자 | `/admin` | 보안 로그인, 회차/코드/라운드/게임/미션/신고 관리, 관계도, 통계 |
| 매장 화면 | `/admin/events/{id}/display` | TV·태블릿용 입장 코드 QR + 밸런스게임 실시간 집계 |
| QR 포스터 | `/admin/poster` | A4 인쇄용 |
| 개인정보 안내 | `/privacy` | 참가 동의 및 처리 안내 |

## 기술 구성
- **Next.js 16 (App Router) + React 19 + TypeScript**
- **PostgreSQL (Supabase)** — `db/schema.sql` 하나로 구축, 여러 번 실행해도 안전
- **실시간**: Supabase Realtime Broadcast로 "변경됨" 신호만 전송 → 각 기기가 자기 권한으로 다시 조회. 신호에는 개인정보가 없음. Realtime 미설정/끊김 시 4초 폴링으로 자동 대체
- **보안**: 모든 데이터는 서버 API를 통해서만 접근. 모든 테이블 RLS 활성화 + 브라우저 역할(anon/authenticated) 권한 회수. 참가자/관리자 세션은 HttpOnly 쿠키, 토큰은 HMAC 해시만 저장. 연락처는 AES-256-GCM 암호화(사회자도 열람 불가)

## 폴더
```
app/            화면과 API (app/api/p = 참가자, app/api/admin = 관리자)
lib/            DB, 인증, 암호화, 검사·유형·유사도, 상태 계산
db/schema.sql   DB 구축 스크립트 (테이블, 제약, RLS, 자동삭제 함수)
scripts/        migrate / create-admin / e2e-test / load-test / ui-test
docs/           배포·운영 매뉴얼, 사회자 매뉴얼, 테스트 보고서, 개인정보 초안, 스크린샷, 포스터 샘플
```

## 로컬 실행
```bash
npm install
cp .env.example .env.local   # 값 채우기 (로컬 http 테스트면 INSECURE_COOKIES=1 추가)
npm run db:migrate           # DATABASE_URL 필요
npm run admin:create -- host owner
npm run build && npm start   # http://localhost:3100
```

## 테스트
```bash
BASE=http://localhost:3100 ADMIN_USER=host ADMIN_PASSWORD=... DATABASE_URL=... \
ANON_DATABASE_URL=... CRON_SECRET=... node scripts/e2e-test.mjs   # 통합 111개 항목
N=30 DURATION=60 node scripts/load-test.mjs                         # 지속 부하
node scripts/ui-test.mjs                                            # iPhone/Android/iPad 에뮬레이션
```
결과는 [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

문서: [배포·운영](docs/DEPLOY.md) · [사회자 진행](docs/HOST_MANUAL.md) · [개인정보·동의 초안](docs/PRIVACY_CONSENT.md)
