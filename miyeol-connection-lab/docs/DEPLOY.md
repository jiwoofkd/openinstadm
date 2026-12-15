# 배포 및 운영 매뉴얼

> 이 문서의 계정 생성·결제·도메인 연결은 **운영자 본인이 직접** 해야 합니다. 코드는 그대로 배포 가능하도록 준비되어 있습니다.

## 1. 준비물
| 항목 | 용도 | 비고 |
|---|---|---|
| Supabase 계정 | PostgreSQL + Realtime | 리전: Seoul(ap-northeast-2) 권장 |
| Vercel 계정 | 웹사이트 호스팅 | GitHub 연동 |
| GitHub 저장소 | 소스 보관 | 이 폴더(`miyeol-connection-lab/`)를 **별도 저장소로 분리** 권장 |
| (선택) 도메인 | 예: `lab.miyeol.kr` | 포춘쿠키 사이트와 다른 서브도메인 |

## 2. Supabase
1. New project → 이름 `miyeol-connection-lab`, 리전 Seoul, DB 비밀번호 저장.
2. **SQL Editor** → `db/schema.sql` 전체 붙여넣고 Run. (또는 로컬에서 `DATABASE_URL=... npm run db:migrate`)
3. **Project Settings → Database → Connection string → Transaction pooler(6543)** 주소 복사 → `DATABASE_URL`.
4. **Project Settings → API**: Project URL → `NEXT_PUBLIC_SUPABASE_URL`, `anon` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `service_role` key → `SUPABASE_SERVICE_ROLE_KEY`(서버 전용, 절대 공개 금지).
5. 확인: Table Editor 에서 모든 테이블에 "RLS enabled" 표시. 정책(policy)은 **일부러 만들지 않습니다**(= 브라우저 직접 접근 0건).

## 3. 관리자 계정 만들기 (로컬 PC에서 1회)
```bash
cd miyeol-connection-lab && npm install
DATABASE_URL="(3번 주소)" npm run admin:create -- 사회자아이디 owner
# 비밀번호(12자 이상)를 입력. 화면에 표시되지 않음
```
사회자를 추가하려면 같은 명령을 다른 아이디로, 비밀번호 변경도 같은 명령(기존 세션은 모두 로그아웃됨).

## 4. Vercel
1. Add New Project → 저장소 선택 → **Root Directory = `miyeol-connection-lab`** (분리 저장소면 기본값).
2. Environment Variables (Production):

| 이름 | 값 |
|---|---|
| `DATABASE_URL` | Supabase pooler 주소 |
| `APP_SECRET` | `openssl rand -hex 32` 결과(64자). **분실·변경 시 진행 중 세션과 저장된 연락처를 복호화할 수 없음** |
| `PUBLIC_BASE_URL` | 실제 주소, 예 `https://lab.miyeol.kr` (QR에 들어감) |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 실시간 신호용 |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버 전용 |
| `CRON_SECRET` | 임의의 긴 문자열 (자동 삭제 크론 인증) |
| `DB_POOL_MAX` | `3` |

3. Deploy. `vercel.json`의 크론이 매일 04:00(KST)에 `/api/cron/purge`를 호출해 보관기간이 지난 회차 데이터를 삭제합니다. 관리자가 회차 목록을 열 때도 한 번 더 실행됩니다.
4. (선택) Settings → Domains 에서 도메인 연결 후 `PUBLIC_BASE_URL` 수정 → Redeploy.

## 5. 배포 후 점검 (10분)
1. `https://주소/admin` → 로그인 화면이 나와야 함(로그인 전 관리자 화면 노출 X).
2. 로그인 → **테스트 회차** 생성 → 회차 설정에서 "회차 시작".
3. 휴대폰 2대로 입장 코드 화면 QR 촬영 → 입장 → 검사 → 첫인상 라운드 시작 → 서로 선택이 즉시 반영되는지.
4. 대형 화면에서 밸런스게임 시작 → 휴대폰 투표가 1~2초 내 반영되면 Realtime 정상(4초 이상 걸리면 폴링 모드: Supabase 키 재확인).
5. 테스트 회차 → 회차 설정 → "테스트 회차 통째 삭제".
6. 원하면 저장소의 테스트 스크립트를 배포 주소로 실행: `BASE=https://주소 ... node scripts/e2e-test.mjs` (테스트 회차로 만들고 지움. `ANON_DATABASE_URL`은 생략 가능).

## 6. 운영
- **매 회차**: 회차 생성(실회차는 테스트 체크 해제) → 예약자 코드 발급/인쇄 → 당일 회차 시작 → 진행 → 회차 종료.
- **보관기간**: 기본 7일. 종료 후 기간이 지나면 개인 데이터 자동 삭제, 익명 통계만 남음. 즉시 삭제는 회차 설정 → "개인 데이터 즉시 삭제".
- **실데이터/테스트 분리**: 테스트 회차는 목록에 `테스트` 표시, 보관 최대 1일, 통째 삭제 가능.
- **백업**: Supabase Pro 는 일일 백업 포함. Free 는 백업 없음.
- **감사 로그**: 관리자 로그인, 대시보드 열람(10분 단위), 모든 조치가 `audit_log` 테이블에 기록됨(회차 삭제 시 함께 삭제).
- **장애 시**: 참가자 화면 상단에 "연결이 끊겼어요" 표시 → 재연결 시 자동 복구. 서버 장애면 Vercel → Deployments → 이전 배포 "Promote".
- **Supabase Free 주의**: 7일간 요청이 없으면 프로젝트가 일시정지됩니다. 회차 전날 관리자 페이지에 한 번 접속하거나 Pro 사용 권장.

## 7. 예상 운영 비용 (추정 — 작성 시점에 요금 페이지를 직접 조회하지 못했음. 기존에 알려진 요금 기준이므로 결제 전 supabase.com/pricing, vercel.com/pricing 에서 반드시 재확인)
| 구성 | 월 비용 | 비고 |
|---|---|---|
| 최소 (Supabase Free + Vercel Hobby) | 0원 | Vercel Hobby 는 **비상업 용도** 약관 → 매장 영업용은 부적합. Supabase Free 는 비활성 7일 시 정지·백업 없음 |
| **권장 (Supabase Pro + Vercel Pro)** | 약 $45 (약 6~7만원) | Supabase Pro $25, Vercel Pro $20/1인 |
| 도메인(선택) | 연 1.5~3만원 | |
| 트래픽 | 사실상 추가 없음 | 30명×3시간 ≈ 3만 요청/회 (부하 테스트 실측 기준 약 10요청/초) — 두 서비스 기본 한도 내 |
