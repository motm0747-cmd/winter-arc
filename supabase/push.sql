-- ═══════════════════════════════════════════════════════════════════════
-- Winter Arc — 알림 (1.5단계)
-- SQL Editor 에서 ① 테이블 부분을 먼저 실행하고, ② cron 부분은 자리표시자를
-- 바꾼 뒤 실행한다. 여러 번 실행해도 안전하다.
-- FRIDAY Flow 의 push_subscriptions 와는 따로 둔다 (Flow 알림이 이 앱으로 오지 않게).
-- ═══════════════════════════════════════════════════════════════════════

-- ① 기기 구독 — 사용자는 자기 것만 추가·삭제, 발송은 서버가 읽어서 한다
create table if not exists public.arc_push (
  id           bigint generated always as identity primary key,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  endpoint     text        not null,
  subscription jsonb       not null,
  created_at   timestamptz not null default now(),
  unique (user_id, endpoint)
);
alter table public.arc_push enable row level security;
drop policy if exists "arc_push is private to owner" on public.arc_push;
create policy "arc_push is private to owner"
  on public.arc_push for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 같은 날 같은 알림을 두 번 보내지 않기 위한 기록 (서버만 씀 — 정책 없음 = 앱에서 접근 불가)
create table if not exists public.arc_push_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  slot    text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, day, slot)
);
alter table public.arc_push_log enable row level security;

-- ② 30분마다 arc-push 함수 부르기
--    <ANON_KEY>    : config.js 의 supabaseAnonKey (공개 키)
--    <CRON_SECRET> : Edge Functions → Secrets 의 ARC_CRON_SECRET 과 같은 값
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('winter-arc-push') where exists (select 1 from cron.job where jobname = 'winter-arc-push');
select cron.schedule(
  'winter-arc-push', '*/30 * * * *',
  $$ select net.http_post(
       url := 'https://qttsgvmmomjdjqhmlead.supabase.co/functions/v1/arc-push',
       headers := jsonb_build_object(
         'Authorization', 'Bearer <ANON_KEY>',
         'x-cron-secret', '<CRON_SECRET>',
         'Content-Type',  'application/json'),
       body := '{"action":"run"}'::jsonb) $$
);
