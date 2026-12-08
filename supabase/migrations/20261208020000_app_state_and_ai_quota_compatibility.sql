alter table public.app_state
  add column if not exists profile_slug text;

update public.app_state
set profile_slug = 'luis'
where profile_slug is null;

alter table public.app_state
  alter column profile_slug set default 'luis',
  alter column profile_slug set not null;

alter table public.app_state
  drop constraint if exists app_state_profile_slug_fkey;

alter table public.app_state
  add constraint app_state_profile_slug_fkey
  foreign key (profile_slug)
  references public.profiles (profile_slug)
  on delete cascade;

drop index if exists public.app_state_module_key_unique;

create unique index if not exists app_state_profile_module_unique
  on public.app_state (profile_slug, module_key);

alter table public.profile_ai_usage
  drop constraint if exists profile_ai_usage_endpoint_check;

alter table public.profile_ai_usage
  add constraint profile_ai_usage_endpoint_check
  check (endpoint in (
    'parse-meal',
    'coach',
    'suggest-meal',
    'generate-workout',
    'plan-personal-tasks'
  ));

create or replace function public.check_profile_ai_quota(
  p_profile_slug text,
  p_endpoint text,
  p_daily_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_profile_slug !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or p_endpoint not in (
      'parse-meal',
      'coach',
      'suggest-meal',
      'generate-workout',
      'plan-personal-tasks'
    )
    or p_daily_limit < 1
  then
    raise exception 'Invalid AI quota request.';
  end if;

  select ai_usage.request_count into current_count
  from public.profile_ai_usage as ai_usage
  where ai_usage.profile_slug = p_profile_slug
    and ai_usage.endpoint = p_endpoint
    and ai_usage.usage_date = current_date;

  return coalesce(current_count, 0) < p_daily_limit;
end;
$$;

revoke all on function public.check_profile_ai_quota(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.check_profile_ai_quota(text, text, integer)
  to service_role;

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
    or p_endpoint not in (
      'parse-meal',
      'coach',
      'suggest-meal',
      'generate-workout',
      'plan-personal-tasks'
    )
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

revoke all on function public.consume_profile_ai_quota(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.consume_profile_ai_quota(text, text, integer)
  to service_role;
