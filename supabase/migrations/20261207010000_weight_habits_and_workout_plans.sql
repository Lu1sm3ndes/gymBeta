alter table public.profiles
  add column if not exists target_kcal numeric not null default 2000
    check (target_kcal >= 0);

update public.profiles
set target_kcal = coalesce((daily_goals ->> 'calories')::numeric, target_kcal)
where daily_goals ? 'calories';

create table if not exists public.profile_workout_plans (
  id uuid primary key default gen_random_uuid(),
  profile_slug text not null references public.profiles (profile_slug) on delete cascade,
  objective text not null check (char_length(objective) between 1 and 200),
  days_per_week smallint not null check (days_per_week between 3 and 5),
  plan jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.profile_workout_plans enable row level security;
revoke all on table public.profile_workout_plans from public, anon, authenticated;
grant select, insert on table public.profile_workout_plans to service_role;

alter table public.profile_ai_usage
  drop constraint if exists profile_ai_usage_endpoint_check;

alter table public.profile_ai_usage
  add constraint profile_ai_usage_endpoint_check
  check (endpoint in ('parse-meal', 'coach', 'suggest-meal', 'generate-workout'));

create or replace function public.consume_profile_ai_quota(
  p_profile_slug text,
  p_endpoint text,
  p_daily_limit integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  consumed_count integer;
begin
  if p_profile_slug !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or p_endpoint not in ('parse-meal', 'coach', 'suggest-meal', 'generate-workout')
    or p_daily_limit < 1
  then
    raise exception 'Invalid AI quota request.';
  end if;

  insert into public.profile_ai_usage (profile_slug, endpoint, usage_date, request_count)
  values (p_profile_slug, p_endpoint, current_date, 1)
  on conflict (profile_slug, endpoint, usage_date) do update
    set request_count = public.profile_ai_usage.request_count + 1
    where public.profile_ai_usage.request_count < p_daily_limit
  returning request_count into consumed_count;

  return consumed_count;
end;
$$;

revoke all on function public.consume_profile_ai_quota(text, text, integer) from public, anon, authenticated;
grant execute on function public.consume_profile_ai_quota(text, text, integer) to service_role;
