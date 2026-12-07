create table if not exists public.app_state (
  module_key text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create unique index if not exists app_state_module_key_unique
  on public.app_state (module_key);

alter table public.app_state enable row level security;

create or replace function public.request_sync_key()
returns text
language sql
stable
set search_path = ''
as $$
  select split_part(
    split_part(
      coalesce(current_setting('request.headers', true)::jsonb ->> 'prefer', ''),
      'sync-key=',
      2
    ),
    ',',
    1
  );
$$;

revoke all on function public.request_sync_key() from public;
grant execute on function public.request_sync_key() to anon, authenticated;

grant select, insert, update on public.app_state to anon, authenticated;

drop policy if exists "Users read their own app state" on public.app_state;
drop policy if exists "Users insert their own app state" on public.app_state;
drop policy if exists "Users update their own app state" on public.app_state;
drop policy if exists "Profile key reads app state" on public.app_state;
drop policy if exists "Profile key inserts app state" on public.app_state;
drop policy if exists "Profile key updates app state" on public.app_state;

create policy "Profile key reads app state"
  on public.app_state for select to anon, authenticated
  using (
    public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

create policy "Profile key inserts app state"
  on public.app_state for insert to anon, authenticated
  with check (
    public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

create policy "Profile key updates app state"
  on public.app_state for update to anon, authenticated
  using (
    public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  )
  with check (
    public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and split_part(module_key, ':', 1) = public.request_sync_key()
  );

create or replace function public.upsert_app_state_if_newer(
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
  if p_module_key !~ '^[a-z0-9][a-z0-9-]{2,63}:(settings|nutrition|workout|tasks|progress)$'
    or split_part(p_module_key, ':', 1) <> public.request_sync_key()
  then
    raise exception 'Invalid profile sync key or module key.';
  end if;

  insert into public.app_state (module_key, data, updated_at)
  values (p_module_key, p_data, p_updated_at)
  on conflict (module_key) do update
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
    where module_key = p_module_key;
  end if;

  return jsonb_build_object('data', saved_row.data, 'updated_at', saved_row.updated_at);
end;
$$;

revoke all on function public.upsert_app_state_if_newer(text, jsonb, timestamptz, boolean) from public;
grant execute on function public.upsert_app_state_if_newer(text, jsonb, timestamptz, boolean) to anon, authenticated;

insert into storage.buckets (id, name, public)
values ('app-media', 'app-media', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Users upload their own app media" on storage.objects;
drop policy if exists "Users delete their own app media" on storage.objects;
drop policy if exists "Profile key uploads app media" on storage.objects;
drop policy if exists "Profile key deletes app media" on storage.objects;

create policy "Profile key uploads app media"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'app-media'
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and (storage.foldername(name))[1] = public.request_sync_key()
  );

create policy "Profile key deletes app media"
  on storage.objects for delete to anon, authenticated
  using (
    bucket_id = 'app-media'
    and public.request_sync_key() ~ '^[a-z0-9][a-z0-9-]{2,63}$'
    and (storage.foldername(name))[1] = public.request_sync_key()
  );
