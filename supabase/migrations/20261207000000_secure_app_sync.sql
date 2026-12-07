create table if not exists public.app_state (
  module_key text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create unique index if not exists app_state_module_key_unique
  on public.app_state (module_key);

alter table public.app_state enable row level security;

grant select, insert, update on public.app_state to authenticated;

drop policy if exists "Users read their own app state" on public.app_state;
create policy "Users read their own app state"
  on public.app_state for select to authenticated
  using (split_part(module_key, ':', 1) = (select auth.uid()::text));

drop policy if exists "Users insert their own app state" on public.app_state;
create policy "Users insert their own app state"
  on public.app_state for insert to authenticated
  with check (split_part(module_key, ':', 1) = (select auth.uid()::text));

drop policy if exists "Users update their own app state" on public.app_state;
create policy "Users update their own app state"
  on public.app_state for update to authenticated
  using (split_part(module_key, ':', 1) = (select auth.uid()::text))
  with check (split_part(module_key, ':', 1) = (select auth.uid()::text));

insert into storage.buckets (id, name, public)
values ('app-media', 'app-media', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Users upload their own app media" on storage.objects;
create policy "Users upload their own app media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'app-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users delete their own app media" on storage.objects;
create policy "Users delete their own app media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'app-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
