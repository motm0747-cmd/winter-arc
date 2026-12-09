-- ═══════════════════════════════════════════════════════════════════════
-- Winter Arc — Supabase 스키마
--
-- FRIDAY Flow 와 같은 프로젝트에서 실행한다. Flow 의 테이블은 건드리지 않는다.
-- 실행: Supabase 대시보드 → SQL Editor → 이 파일 전체 붙여넣기 → Run
-- 여러 번 실행해도 안전하다(if not exists / drop policy if exists).
-- ═══════════════════════════════════════════════════════════════════════

-- 1) 사용자별 앱 상태 한 줄 (Flow 의 flow_state 와 같은 구조)
create table if not exists public.arc_state (
  user_id    uuid        primary key references auth.users(id) on delete cascade,
  data       jsonb       not null default '{}'::jsonb,
  rev        bigint      not null default 0,      -- 단조 증가 리비전(충돌 판정용)
  updated_at timestamptz not null default now()
);

alter table public.arc_state enable row level security;

drop policy if exists "arc_state is private to owner" on public.arc_state;
create policy "arc_state is private to owner"
  on public.arc_state
  for all
  to authenticated
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2) 버전 기록 — 저장할 때마다 스냅샷, 사용자당 최근 30개만
create table if not exists public.arc_state_history (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  data       jsonb       not null,
  rev        bigint      not null,
  saved_at   timestamptz not null default now()
);

alter table public.arc_state_history enable row level security;

drop policy if exists "arc_state_history is private to owner" on public.arc_state_history;
create policy "arc_state_history is private to owner"
  on public.arc_state_history
  for all
  to authenticated
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.arc_state_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.arc_state_history(user_id, data, rev)
  values (new.user_id, new.data, new.rev);

  delete from public.arc_state_history
  where user_id = new.user_id
    and id not in (
      select id from public.arc_state_history
      where user_id = new.user_id
      order by id desc
      limit 30
    );
  return new;
end;
$$;

drop trigger if exists trg_arc_state_snapshot on public.arc_state;
create trigger trg_arc_state_snapshot
  after insert or update on public.arc_state
  for each row execute function public.arc_state_snapshot();

-- 3) 실시간 — 다른 기기에서 저장하면 바로 받아온다
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'arc_state'
  ) then
    execute 'alter publication supabase_realtime add table public.arc_state';
  end if;
end $$;
