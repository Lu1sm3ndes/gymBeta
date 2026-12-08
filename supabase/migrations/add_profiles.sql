-- Add profile ownership while retaining the existing sync RPC and app-state
-- payload format. All rows created before profiles existed belong to luis.
create table if not exists public.profiles (
  slug text not null,
  profile_slug text primary key
    check (profile_slug ~ '^[a-z0-9][a-z0-9-]{2,63}$'),
  display_name text not null,
  access_code text,
  role text not null default 'user' check (role in ('admin', 'user')),
  daily_goals jsonb not null default
    '{"calories":2000,"protein":150,"carbs":200,"fat":65}'::jsonb,
  notes text not null default '',
  auth_user_id uuid unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists slug text not null default 'luis',
  add column if not exists profile_slug text,
  add column if not exists display_name text,
  add column if not exists access_code text,
  add column if not exists role text not null default 'user',
  add column if not exists daily_goals jsonb not null
    default '{"calories":2000,"protein":150,"carbs":200,"fat":65}'::jsonb,
  add column if not exists notes text not null default '',
  add column if not exists auth_user_id uuid unique
    references auth.users (id) on delete cascade,
  add column if not exists created_at timestamptz not null default now();

alter table public.profiles
  alter column access_code drop not null;

update public.profiles
set profile_slug = slug
where profile_slug is null
  and slug ~ '^[a-z0-9][a-z0-9-]{2,63}$';

create unique index if not exists profiles_profile_slug_unique
  on public.profiles (profile_slug);

update public.profiles
set display_name = initcap(replace(profile_slug, '-', ' '))
where display_name is null or btrim(display_name) = '';

alter table public.profiles
  alter column display_name set not null;

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check check (role in ('admin', 'user'));

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

-- Keep the existing luis account connected if its synthetic Auth identity was
-- already provisioned. The profile row remains available for later provisioning
-- if it was not.
insert into public.profiles (slug, profile_slug, display_name, auth_user_id)
select
  'luis',
  'luis',
  'Luis',
  (
    select users.id
    from auth.users as users
    where users.email = 'luis@profiles.gym-macro-tracker.invalid'
    limit 1
  )
on conflict (profile_slug) do update
set slug = excluded.slug,
    display_name = coalesce(nullif(btrim(public.profiles.display_name), ''), excluded.display_name),
    auth_user_id = coalesce(public.profiles.auth_user_id, excluded.auth_user_id);

update public.profiles
set display_name = coalesce(nullif(btrim(display_name), ''), 'Luis'),
    role = 'admin'
where profile_slug = 'luis';

alter table public.app_state
  add column if not exists profile_slug text not null default 'luis';

-- Existing sync records were created for the single luis profile, regardless
-- of the device-specific sync-key prefix in module_key.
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

-- RLS policies cannot query the private profiles table directly without
-- granting clients access to its rows. This function returns only the caller's
-- own slug and is used by the app-state and media policies below.
create or replace function public.request_profile_slug()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select profiles.profile_slug
  from public.profiles as profiles
  where profiles.auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke all on function public.request_profile_slug() from public, anon;
grant execute on function public.request_profile_slug() to authenticated;

drop policy if exists "Users read their own app state" on public.app_state;
drop policy if exists "Users insert their own app state" on public.app_state;
drop policy if exists "Users update their own app state" on public.app_state;
drop policy if exists "Profile key reads app state" on public.app_state;
drop policy if exists "Profile key inserts app state" on public.app_state;
drop policy if exists "Profile key updates app state" on public.app_state;
drop policy if exists "Profile slug reads app state" on public.app_state;
drop policy if exists "Profile slug inserts app state" on public.app_state;
drop policy if exists "Profile slug updates app state" on public.app_state;

revoke all on table public.app_state from anon;
grant select, insert, update on table public.app_state to authenticated;

create policy "Profile slug reads app state"
  on public.app_state for select to authenticated
  using (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

create policy "Profile slug inserts app state"
  on public.app_state for insert to authenticated
  with check (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

create policy "Profile slug updates app state"
  on public.app_state for update to authenticated
  using (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  )
  with check (
    profile_slug = (select public.request_profile_slug())
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

-- Remove the previous anonymous-compatible signature so old clients cannot
-- bypass profile ownership checks after this migration is applied.
drop function if exists public.upsert_app_state_if_newer(
  text,
  jsonb,
  timestamptz,
  boolean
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
begin
  if p_profile_slug !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or p_profile_slug <> public.request_profile_slug()
    or p_module_key !~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    or split_part(p_module_key, ':', 1) <> public.request_sync_key()
  then
    raise exception 'Invalid profile or sync key.';
  end if;

  insert into public.app_state (profile_slug, module_key, data, updated_at)
  values (p_profile_slug, p_module_key, p_data, p_updated_at)
  on conflict (profile_slug, module_key) do update
    set data = excluded.data,
        updated_at = case
          when p_force then greatest(clock_timestamp(), public.app_state.updated_at + interval '1 microsecond')
          else excluded.updated_at
        end
    where p_force or public.app_state.updated_at <= excluded.updated_at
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

revoke all on function public.upsert_app_state_if_newer(
  text,
  text,
  jsonb,
  timestamptz,
  boolean
) from public, anon;
grant execute on function public.upsert_app_state_if_newer(
  text,
  text,
  jsonb,
  timestamptz,
  boolean
) to authenticated;

drop policy if exists "Users upload their own app media" on storage.objects;
drop policy if exists "Users delete their own app media" on storage.objects;
drop policy if exists "Profile key uploads app media" on storage.objects;
drop policy if exists "Profile key deletes app media" on storage.objects;
drop policy if exists "Profile slug uploads app media" on storage.objects;
drop policy if exists "Profile slug deletes app media" on storage.objects;

create policy "Profile slug uploads app media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-media'
    and public.request_profile_slug() = (storage.foldername(name))[1]
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and (storage.foldername(name))[2] = public.request_sync_key()
  );

create policy "Profile slug deletes app media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'app-media'
    and public.request_profile_slug() = (storage.foldername(name))[1]
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and (storage.foldername(name))[2] = public.request_sync_key()
  );

create table if not exists public.profile_ai_usage (
  profile_slug text not null references public.profiles (profile_slug) on delete cascade,
  endpoint text not null check (endpoint in ('parse-meal', 'coach', 'suggest-meal')),
  usage_date date not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (profile_slug, endpoint, usage_date)
);

alter table public.profile_ai_usage enable row level security;
revoke all on table public.profile_ai_usage from public, anon, authenticated;
grant select, insert, update, delete on table public.profile_ai_usage to service_role;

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
    or p_endpoint not in ('parse-meal', 'coach', 'suggest-meal')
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
