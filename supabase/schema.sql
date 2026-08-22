-- 크루즈 예약 ERP 스키마 (Supabase/Postgres)
--
-- 업무 순서:
--   1. 여행 상담 및 예약           -> events (행사)
--   2. 대표 예약자/연락처/인원/    -> bookings (예약 레이블) + booking_roster (사전 한글명단)
--      한글명단/루밍 정보 확인
--   3. 여권 업로드 URL 전송        -> booking_tokens
--   4. 여권 정보 취합              -> passengers (고객이 직접 제출, 백엔드 서버만 기록)
--   5. 대표 예약자 내 명단 동일    -> passengers.match_status (roster 대조)
--      승객 체크
--   6. 해당 레이블 내 정보 업데이트 -> passengers upsert (booking_id, roster_id 기준)
--
-- 보안 원칙:
--   - 여권번호는 애플리케이션 레벨(AES-256-GCM)로 암호화한 값만 저장한다. DB 자체가
--     털려도 평문 여권번호는 나오지 않는다 (키는 DB 밖, 백엔드 서버 환경변수/시크릿에만 존재).
--   - 고객(공개 인터넷)은 이 DB에 직접 접근하지 않는다. 반드시 Express 백엔드(서비스 롤 키)를
--     경유한다. 어드민 웹앱(직원)만 Supabase Auth로 로그인해 RLS 하에 직접 접근한다.
--   - 어드민 웹앱은 절대 passengers.passport_number_encrypted 원문 컬럼을 읽지 않는다.
--     아래 passengers_admin_view(마스킹된 값만 노출)만 사용한다.

create extension if not exists "pgcrypto";

-- ============ events (행사) ============
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  name text not null,                    -- 예: 코스타 세레나 "May Festival" 기륭/나가사키 전세 크루즈 6일
  ship_name text,
  route text,                            -- 예: 기륭 / 나가사키
  departure_date date not null,
  return_date date,
  capacity int,                          -- 총 정원 (선택)
  fare_sheet_url text,                   -- 요금표 첨부파일 (Supabase Storage 참조)
  status text not null default 'recruiting'
    check (status in ('recruiting', 'closed', 'completed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ============ bookings (예약 레이블) ============
create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  agency_name text,                      -- 소속1 (여행사명)
  group_name text,                       -- 소속2 (그룹/단체명)
  lead_name text not null,               -- 대표 예약자
  lead_phone text not null,
  party_size int not null default 1,
  cabin_type text,                       -- 예: IP2
  rooming_note text,
  status text not null default 'draft'
    check (status in ('draft', 'link_sent', 'collecting', 'completed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bookings_event on bookings(event_id);

-- ============ booking_roster (여권 도착 전 사전 입력 한글명단) ============
create table if not exists booking_roster (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  seq int not null default 1,
  korean_name text not null,
  rooming_group int,
  created_at timestamptz not null default now()
);

create index if not exists idx_roster_booking on booking_roster(booking_id);

-- ============ booking_tokens (1회성 업로드 링크) ============
-- 토큰 원문은 저장하지 않고 해시만 저장한다 (DB 유출 시에도 링크 위조 불가).
create table if not exists booking_tokens (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_tokens_booking on booking_tokens(booking_id);

-- ============ passengers (실제 제출된 여권 정보) ============
create table if not exists passengers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  roster_id uuid references booking_roster(id) on delete set null,
  match_status text not null default 'unmatched'
    check (match_status in ('matched', 'unmatched', 'extra')),
  korean_name text,
  surname text not null,
  given_names text not null,
  sex text not null check (sex in ('M', 'F')),
  date_of_birth date not null,
  nationality text not null,
  passport_number_encrypted text not null,  -- AES-256-GCM(base64), 애플리케이션에서 암호화
  passport_number_masked text not null,     -- 화면 표시용 (예: M0339****0)
  date_of_issue date not null,
  date_of_expiry date not null,
  medical_notes text,
  image_storage_key text,                   -- 암호화된 원본 이미지 오브젝트 스토리지 참조
  submitted_at timestamptz not null default now()
);

create index if not exists idx_passengers_booking on passengers(booking_id);
create unique index if not exists uq_passengers_roster on passengers(roster_id) where roster_id is not null;

-- 어드민 웹앱은 이 뷰만 사용한다 (암호화된 여권번호 원문 컬럼 미노출)
create or replace view passengers_admin_view as
  select
    id, booking_id, roster_id, match_status, korean_name, surname, given_names,
    sex, date_of_birth, nationality, passport_number_masked,
    date_of_issue, date_of_expiry, medical_notes, submitted_at
  from passengers;

-- ============ updated_at 자동 갱신 ============
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_bookings_updated_at on bookings;
create trigger trg_bookings_updated_at
  before update on bookings
  for each row execute function set_updated_at();

-- ============ RLS: 직원(인증된 Supabase Auth 사용자)만 접근 ============
-- 이 프로젝트의 모든 Auth 계정은 내부 직원 전용이라고 가정한다 (공개 가입 비활성화 필요).
alter table events enable row level security;
alter table bookings enable row level security;
alter table booking_roster enable row level security;
alter table passengers enable row level security;
alter table booking_tokens enable row level security;

create policy "staff full access - events" on events
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "staff full access - bookings" on bookings
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "staff full access - roster" on booking_roster
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- passengers/booking_tokens: 직원은 조회만 가능 (쓰기는 백엔드 서비스 롤 전용 — 여권 데이터는
-- 반드시 서버의 암호화/검증 로직을 거쳐야 하므로 어드민 웹앱에서 직접 insert/update 금지).
create policy "staff read passengers" on passengers
  for select using (auth.role() = 'authenticated');
create policy "staff read tokens metadata" on booking_tokens
  for select using (auth.role() = 'authenticated');

-- passengers_admin_view는 기본적으로 base table의 RLS를 따르지만, 명시적으로도 권한을 제한한다.
revoke all on passengers from anon, authenticated;
grant select on passengers_admin_view to authenticated;
