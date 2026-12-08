create table if not exists public.task_categories (
  profile_slug text not null default 'luis'
    references public.profiles (profile_slug) on delete cascade,
  id text not null,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  primary key (profile_slug, id),
  unique (profile_slug, name)
);

create table if not exists public.tasks (
  profile_slug text not null default 'luis'
    references public.profiles (profile_slug) on delete cascade,
  id text not null,
  category_id text not null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category text not null default 'Geral' check (category in ('Uni', 'Geral')),
  semester text not null default '1.º Semestre',
  course_id text,
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array'),
  due_date date,
  priority text check (priority is null or priority in ('low', 'medium', 'high')),
  completed boolean not null default false,
  primary key (profile_slug, id),
  foreign key (profile_slug, category_id)
    references public.task_categories (profile_slug, id)
    on delete cascade
);

create index if not exists tasks_profile_category_due_idx
  on public.tasks (profile_slug, category_id, due_date);

alter table public.task_categories enable row level security;
alter table public.tasks enable row level security;
revoke all on table public.task_categories, public.tasks from public, anon, authenticated;

create or replace function public.seed_profile_task_categories(p_profile_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.task_categories (profile_slug, id, name, color, sort_order)
  values
    (p_profile_slug, 'task-category-' || p_profile_slug || '-university', 'Universidade', '#a3e635', 0),
    (p_profile_slug, 'task-category-' || p_profile_slug || '-sport', 'Desporto', '#38bdf8', 1),
    (p_profile_slug, 'task-category-' || p_profile_slug || '-professional', 'Profissional', '#c084fc', 2),
    (p_profile_slug, 'task-category-' || p_profile_slug || '-personal', 'Hobbies / Pessoal', '#fb923c', 3)
  on conflict (profile_slug, id) do nothing;
end;
$$;

revoke all on function public.seed_profile_task_categories(text) from public, anon, authenticated;

create or replace function public.seed_new_profile_task_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_profile_task_categories(new.profile_slug);
  return new;
end;
$$;

drop trigger if exists profiles_seed_task_categories on public.profiles;
create trigger profiles_seed_task_categories
  after insert on public.profiles
  for each row execute function public.seed_new_profile_task_categories();

do $$
declare
  profile_record record;
begin
  for profile_record in select profile_slug from public.profiles loop
    perform public.seed_profile_task_categories(profile_record.profile_slug);
  end loop;
end;
$$;

-- Existing app-state tasks belong to luis unless explicitly scoped otherwise.
update public.app_state as state
set data = jsonb_build_object(
  'categories',
  coalesce(
    state.data -> 'categories',
    jsonb_build_array(
      jsonb_build_object('id', 'task-category-' || state.profile_slug || '-university', 'profileSlug', state.profile_slug, 'name', 'Universidade', 'color', '#a3e635', 'sortOrder', 0, 'createdAt', '1970-01-01T00:00:00.000Z'),
      jsonb_build_object('id', 'task-category-' || state.profile_slug || '-sport', 'profileSlug', state.profile_slug, 'name', 'Desporto', 'color', '#38bdf8', 'sortOrder', 1, 'createdAt', '1970-01-01T00:00:00.000Z'),
      jsonb_build_object('id', 'task-category-' || state.profile_slug || '-professional', 'profileSlug', state.profile_slug, 'name', 'Profissional', 'color', '#c084fc', 'sortOrder', 2, 'createdAt', '1970-01-01T00:00:00.000Z'),
      jsonb_build_object('id', 'task-category-' || state.profile_slug || '-personal', 'profileSlug', state.profile_slug, 'name', 'Hobbies / Pessoal', 'color', '#fb923c', 'sortOrder', 3, 'createdAt', '1970-01-01T00:00:00.000Z')
    )
  ),
  'tasks',
  coalesce(
    (
      select jsonb_agg(
        task_row.task ||
        jsonb_build_object(
          'categoryId', coalesce(task_row.task -> 'categoryId', task_row.task -> 'category_id', to_jsonb('task-category-' || state.profile_slug || '-university')),
          'profileSlug', state.profile_slug,
          'priority', coalesce(task_row.task -> 'priority', 'null'::jsonb)
        )
      )
      from jsonb_array_elements(
        case
          when jsonb_typeof(state.data) = 'array' then state.data
          when jsonb_typeof(state.data -> 'tasks') = 'array' then state.data -> 'tasks'
          else '[]'::jsonb
        end
      ) as task_row(task)
    ),
    '[]'::jsonb
  )
)
where state.module_key like '%:tasks';

insert into public.tasks (
  profile_slug, id, category_id, title, category, semester, course_id,
  tags, due_date, priority, completed
)
select
  state.profile_slug,
  task_row.task ->> 'id',
  coalesce(task_row.task ->> 'categoryId', task_row.task ->> 'category_id', 'task-category-' || state.profile_slug || '-university'),
  task_row.task ->> 'title',
  case when task_row.task ->> 'category' = 'Uni' then 'Uni' else 'Geral' end,
  coalesce(task_row.task ->> 'semester', '1.º Semestre'),
  nullif(task_row.task ->> 'courseId', ''),
  coalesce(task_row.task -> 'tags', '[]'::jsonb),
  case
    when coalesce(task_row.task ->> 'dueDate', task_row.task ->> 'due_date') ~ '^\d{4}-\d{2}-\d{2}$'
      then coalesce(task_row.task ->> 'dueDate', task_row.task ->> 'due_date')::date
    else null
  end,
  case when task_row.task ->> 'priority' in ('low', 'medium', 'high') then task_row.task ->> 'priority' else null end,
  coalesce((task_row.task ->> 'completed')::boolean, false)
from public.app_state as state
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(state.data -> 'tasks') = 'array' then state.data -> 'tasks'
    else '[]'::jsonb
  end
) as task_row(task)
where state.module_key like '%:tasks'
  and jsonb_typeof(state.data -> 'tasks') = 'array'
  and task_row.task ->> 'id' is not null
  and task_row.task ->> 'title' is not null
on conflict (profile_slug, id) do nothing;

create or replace function public.sync_profile_tasks(
  p_profile_slug text,
  p_categories jsonb,
  p_tasks jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_profile_slug !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or p_profile_slug <> public.request_profile_slug()
    or public.request_sync_key() !~ '^[a-z0-9][a-z0-9-]{2,63}$'
    or jsonb_typeof(p_categories) <> 'array'
    or jsonb_typeof(p_tasks) <> 'array'
  then
    raise exception 'Invalid profile task synchronization request.';
  end if;

  if jsonb_array_length(p_categories) = 0 then
    perform public.seed_profile_task_categories(p_profile_slug);
  else
    insert into public.task_categories (profile_slug, id, name, color, sort_order, created_at)
    select p_profile_slug, category.id, category.name, category.color,
      category.sort_order, coalesce(category.created_at, now())
    from jsonb_to_recordset(p_categories) as category(
      id text,
      name text,
      color text,
      sort_order integer,
      created_at timestamptz
    )
    on conflict (profile_slug, id) do update
      set name = excluded.name,
          color = excluded.color,
          sort_order = excluded.sort_order;

    delete from public.task_categories as existing
    where existing.profile_slug = p_profile_slug
      and not exists (
        select 1
        from jsonb_to_recordset(p_categories) as category(id text)
        where category.id = existing.id
      );
  end if;

  delete from public.tasks where profile_slug = p_profile_slug;

  insert into public.tasks (
    profile_slug, id, category_id, title, category, semester, course_id,
    tags, due_date, priority, completed
  )
  select
    p_profile_slug,
    task.id,
    coalesce(task.category_id, (
      select category.id
      from public.task_categories as category
      where category.profile_slug = p_profile_slug
      order by category.sort_order
      limit 1
    )),
    task.title,
    coalesce(task.category, 'Geral'),
    coalesce(task.semester, '1.º Semestre'),
    task.course_id,
    coalesce(task.tags, '[]'::jsonb),
    task.due_date,
    task.priority,
    coalesce(task.completed, false)
  from jsonb_to_recordset(p_tasks) as task(
    id text,
    category_id text,
    title text,
    category text,
    semester text,
    course_id text,
    tags jsonb,
    due_date date,
    priority text,
    completed boolean
  );
end;
$$;

revoke all on function public.sync_profile_tasks(text, jsonb, jsonb) from public, anon;
grant execute on function public.sync_profile_tasks(text, jsonb, jsonb) to authenticated;
