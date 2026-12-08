-- Consolidate the most recent state for each module under the account identity.
-- Legacy rows remain available so older installations can still be recovered.
with ranked_state as (
  select
    state.profile_slug,
    split_part(state.module_key, ':', 2) as module_name,
    state.data,
    state.updated_at,
    row_number() over (
      partition by state.profile_slug, split_part(state.module_key, ':', 2)
      order by state.updated_at desc, state.module_key
    ) as row_number
  from public.app_state as state
  where state.module_key ~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
)
insert into public.app_state (profile_slug, module_key, data, updated_at)
select profile_slug, profile_slug || ':' || module_name, data, updated_at
from ranked_state
where row_number = 1
on conflict (profile_slug, module_key) do update
set data = excluded.data,
    updated_at = excluded.updated_at
where public.app_state.updated_at < excluded.updated_at;

drop policy if exists "Profile slug reads app state" on public.app_state;
drop policy if exists "Profile slug inserts app state" on public.app_state;
drop policy if exists "Profile slug updates app state" on public.app_state;
drop policy if exists "Profile account reads app state" on public.app_state;
drop policy if exists "Profile account inserts app state" on public.app_state;
drop policy if exists "Profile account updates app state" on public.app_state;

create policy "Profile account reads app state"
  on public.app_state for select to authenticated
  using (profile_slug = (select public.request_profile_slug()));

create policy "Profile account inserts app state"
  on public.app_state for insert to authenticated
  with check (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() = profile_slug
    and module_key ~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    and split_part(module_key, ':', 1) = profile_slug
  );

create policy "Profile account updates app state"
  on public.app_state for update to authenticated
  using (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() = profile_slug
    and module_key ~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    and split_part(module_key, ':', 1) = profile_slug
  )
  with check (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() = profile_slug
    and module_key ~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    and split_part(module_key, ':', 1) = profile_slug
  );

create or replace function public.upsert_app_state_if_newer(
  p_profile_slug text,
  p_module_key text,
  p_data jsonb,
  p_updated_at timestamptz,
  p_force boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_row public.app_state%rowtype;
  legacy_row public.app_state%rowtype;
begin
  if p_profile_slug !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or p_profile_slug <> public.request_profile_slug()
    or p_module_key !~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    or split_part(p_module_key, ':', 1) <> p_profile_slug
    or public.request_sync_key() <> p_profile_slug
  then
    raise exception 'Invalid profile or canonical module key.';
  end if;

  -- Keep p_force for callers on older clients; it never bypasses timestamp checks.
  select * into saved_row
  from public.app_state
  where profile_slug = p_profile_slug
    and module_key = p_module_key;

  if not found then
    select * into legacy_row
    from public.app_state
    where profile_slug = p_profile_slug
      and module_key ~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
      and split_part(module_key, ':', 2) = split_part(p_module_key, ':', 2)
      and module_key <> p_module_key
    order by updated_at desc, module_key
    limit 1;

    if found and legacy_row.updated_at >= p_updated_at then
      return jsonb_build_object('data', legacy_row.data, 'updated_at', legacy_row.updated_at);
    end if;
  end if;

  insert into public.app_state (profile_slug, module_key, data, updated_at)
  values (p_profile_slug, p_module_key, p_data, p_updated_at)
  on conflict (profile_slug, module_key) do update
    set data = excluded.data,
        updated_at = excluded.updated_at
    where public.app_state.updated_at < excluded.updated_at
  returning * into saved_row;

  if not found then
    select * into saved_row
    from public.app_state
    where profile_slug = p_profile_slug
      and module_key = p_module_key;
  end if;

  return jsonb_build_object('data', saved_row.data, 'updated_at', saved_row.updated_at);
end;
$$;

revoke all on function public.upsert_app_state_if_newer(text, text, jsonb, timestamptz, boolean)
  from public, anon;
grant execute on function public.upsert_app_state_if_newer(text, text, jsonb, timestamptz, boolean)
  to authenticated;

drop policy if exists "Profile key uploads app media" on storage.objects;
drop policy if exists "Profile key deletes app media" on storage.objects;
drop policy if exists "Profile slug uploads app media" on storage.objects;
drop policy if exists "Profile slug deletes app media" on storage.objects;
drop policy if exists "Profile account uploads app media" on storage.objects;
drop policy if exists "Profile account deletes app media" on storage.objects;

create policy "Profile account uploads app media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-media'
    and public.request_profile_slug() = (storage.foldername(name))[1]
    and public.request_sync_key() = public.request_profile_slug()
    and (storage.foldername(name))[2] = public.request_profile_slug()
  );

create policy "Profile account deletes app media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'app-media'
    and public.request_profile_slug() = (storage.foldername(name))[1]
    and public.request_sync_key() = public.request_profile_slug()
    and (storage.foldername(name))[2] = public.request_profile_slug()
  );

alter table public.profile_ai_usage
  drop constraint if exists profile_ai_usage_endpoint_check;

alter table public.profile_ai_usage
  add constraint profile_ai_usage_endpoint_check
  check (endpoint in ('parse-meal', 'coach', 'suggest-meal', 'generate-workout'));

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
    or p_endpoint not in ('parse-meal', 'coach', 'suggest-meal', 'generate-workout')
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

revoke all on function public.consume_profile_ai_quota(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.consume_profile_ai_quota(text, text, integer)
  to service_role;
