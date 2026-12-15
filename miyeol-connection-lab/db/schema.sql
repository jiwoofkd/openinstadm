-- 미열 인연연구소 (MIYEOL CONNECTION LAB) 데이터베이스 스키마
-- PostgreSQL 15+ / Supabase 호환. 여러 번 실행해도 안전(idempotent)하도록 작성.
-- 모든 데이터 접근은 서버(Next.js Route Handler)를 통해서만 이루어진다.
-- 브라우저(anon / authenticated 역할)는 어떤 테이블도 읽거나 쓸 수 없다(RLS + 권한 회수).

create extension if not exists pgcrypto;

-- ───────────────────────── 관리자 ─────────────────────────
create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  role text not null default 'host' check (role in ('owner','host')),
  created_at timestamptz not null default now()
);

create table if not exists admin_sessions (
  token_hash text primary key,
  admin_id uuid not null references admins(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- 로그인/입장코드 시도 제한
create table if not exists rate_limits (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists rate_limits_key_at on rate_limits(key, at);

-- ───────────────────────── 회차 ─────────────────────────
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  venue text not null default '미열 미아사거리점',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','open','closed','purged')),
  is_test boolean not null default false,
  max_picks int not null default 2 check (max_picks between 1 and 5),
  round_first text not null default 'pending' check (round_first in ('pending','open','closed')),
  round_middle text not null default 'pending' check (round_middle in ('pending','open','closed')),
  round_final text not null default 'pending' check (round_final in ('pending','open','closed')),
  results_reveal_at timestamptz,
  letters_enabled boolean not null default true,
  letter_limit int not null default 3 check (letter_limit between 0 and 20),
  require_id_check boolean not null default false,
  retention_days int not null default 7 check (retention_days between 0 and 90),
  closed_at timestamptz,
  purge_after timestamptz,
  stats_snapshot jsonb,
  version bigint not null default 1,
  created_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists events_status on events(status);

create table if not exists entry_codes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  code text not null unique,
  kind text not null check (kind in ('walkin','reservation')),
  label text,
  max_uses int check (max_uses is null or max_uses > 0),
  use_count int not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists entry_codes_event on entry_codes(event_id);

-- ───────────────────────── 참가자 ─────────────────────────
create table if not exists participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  nickname text not null,
  nickname_key text not null,
  kind text not null check (kind in ('walkin','reservation')),
  entry_code_id uuid references entry_codes(id) on delete set null,
  status text not null default 'active' check (status in ('active','left','withdrawn','banned')),
  gender text check (gender in ('male','female','other')),
  birth_year int check (birth_year between 1900 and 2100),
  pref_gender text check (pref_gender in ('male','female','any')),
  pref_age_min int,
  pref_age_max int,
  mbti text check (mbti is null or mbti ~ '^[EI][NS][TF][JP]$'),
  purpose text check (purpose in ('romance','friend','talk','open')),
  intro text check (intro is null or char_length(intro) <= 60),
  answers jsonb,
  type_code text,
  quiz_done_at timestamptz,
  id_checked boolean not null default false,
  consent_version text not null,
  consent_at timestamptz not null,
  host_view_consent boolean not null check (host_view_consent),
  token_hash text not null unique,
  recovery_hash text not null,
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists participants_event_nick on participants(event_id, nickname_key);
create index if not exists participants_event_status on participants(event_id, status);

-- 호감 선택 (라운드별 현재값). targets 가 비어 있고 is_none = true 이면 "선택하지 않음"
create table if not exists ballots (
  voter_id uuid not null references participants(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  round text not null check (round in ('first','middle','final')),
  targets uuid[] not null default '{}',
  is_none boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (voter_id, round),
  check ((is_none and cardinality(targets) = 0) or (not is_none and cardinality(targets) > 0))
);
create index if not exists ballots_event_round on ballots(event_id, round);

-- 호감 변경 이력 (시간대별 변화 기록)
create table if not exists ballot_history (
  id bigserial primary key,
  voter_id uuid not null references participants(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  round text not null,
  targets uuid[] not null,
  is_none boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists ballot_history_event on ballot_history(event_id, created_at);

-- 비밀 우체국
create table if not exists letters (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  sender_id uuid not null references participants(id) on delete cascade,
  recipient_id uuid not null references participants(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  anonymous boolean not null default true,
  hidden boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists letters_recipient on letters(recipient_id);
create index if not exists letters_event on letters(event_id);

-- 밸런스 게임
create table if not exists balance_questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  prompt text not null check (char_length(prompt) <= 120),
  option_a text not null check (char_length(option_a) <= 60),
  option_b text not null check (char_length(option_b) <= 60),
  sort int not null default 0,
  status text not null default 'ready' check (status in ('ready','open','closed')),
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists balance_questions_event on balance_questions(event_id, sort);

create table if not exists balance_votes (
  question_id uuid not null references balance_questions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  choice text not null check (choice in ('a','b')),
  updated_at timestamptz not null default now(),
  primary key (question_id, participant_id)
);

-- 개인별 대화 미션
create table if not exists missions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  body text not null check (char_length(body) <= 200),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists missions_participant on missions(participant_id);

-- 상호 동의 기반 연락처 교환 (연락처는 서버 키로 AES-256-GCM 암호화 저장)
create table if not exists contact_consents (
  owner_id uuid not null references participants(id) on delete cascade,
  target_id uuid not null references participants(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  contact_enc text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, target_id)
);

-- 애프터 신청
create table if not exists after_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  from_id uuid not null references participants(id) on delete cascade,
  to_id uuid not null references participants(id) on delete cascade,
  message text check (message is null or char_length(message) <= 200),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (from_id, to_id)
);

-- 차단 / 신고
create table if not exists blocks (
  blocker_id uuid not null references participants(id) on delete cascade,
  blocked_id uuid not null references participants(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  reporter_id uuid references participants(id) on delete set null,
  target_id uuid references participants(id) on delete set null,
  reason text not null check (reason in ('harassment','inappropriate','fake','minor','other')),
  detail text check (detail is null or char_length(detail) <= 500),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  admin_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists reports_event on reports(event_id);

-- 관리자 열람/조치 감사 로그
create table if not exists audit_log (
  id bigserial primary key,
  event_id uuid references events(id) on delete cascade,
  admin_id uuid references admins(id) on delete set null,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- ───────────────────────── 자동 삭제 ─────────────────────────
-- 보관 기간이 지난 회차의 개인 데이터를 삭제한다. 익명 통계(stats_snapshot)만 남긴다.
create or replace function purge_expired_events() returns int
language plpgsql as $$
declare n int;
begin
  with targets as (
    select id from events
    where status = 'closed' and purge_after is not null and purge_after <= now()
  ), del as (
    delete from participants where event_id in (select id from targets) returning 1
  ), del_codes as (
    delete from entry_codes where event_id in (select id from targets) returning 1
  ), del_audit as (
    delete from audit_log where event_id in (select id from targets) returning 1
  ), upd as (
    update events set status = 'purged', updated_at = now(), version = version + 1
    where id in (select id from targets) returning 1
  )
  select count(*) into n from upd;
  -- 참가자 삭제 시 ballots/letters/missions 등은 on delete cascade 로 함께 삭제됨
  delete from balance_questions where event_id in (select id from events where status = 'purged');
  delete from reports where event_id in (select id from events where status = 'purged');
  delete from admin_sessions where expires_at < now();
  delete from rate_limits where at < now() - interval '1 day';
  return n;
end $$;

-- ───────────────────────── 접근 통제 (RLS) ─────────────────────────
-- 모든 테이블에 RLS 를 켜고 정책을 만들지 않는다 = 브라우저용 역할은 0행.
-- 서버는 테이블 소유자(postgres) 연결로 접근하므로 RLS 우회(소유자) + 코드 레벨 권한검사를 한다.
do $$
declare t text;
begin
  foreach t in array array['admins','admin_sessions','rate_limits','events','entry_codes','participants',
    'ballots','ballot_history','letters','balance_questions','balance_votes','missions',
    'contact_consents','after_requests','blocks','reports','audit_log']
  loop
    execute format('alter table %I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on table %I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on table %I from authenticated', t);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function purge_expired_events() from anon';
    execute 'revoke all on all sequences in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke execute on function purge_expired_events() from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
  end if;
end $$;
revoke execute on function purge_expired_events() from public;
