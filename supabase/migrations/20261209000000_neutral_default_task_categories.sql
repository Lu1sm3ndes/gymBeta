create or replace function public.seed_profile_task_categories(p_profile_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.task_categories (profile_slug, id, name, color, sort_order)
  values
    (p_profile_slug, 'task-category-' || p_profile_slug || '-personal', 'Pessoal', '#a3e635', 0),
    (p_profile_slug, 'task-category-' || p_profile_slug || '-work-study', 'Trabalho / Estudo', '#38bdf8', 1),
    (p_profile_slug, 'task-category-' || p_profile_slug || '-health-training', 'Saúde & Treino', '#c084fc', 2)
  on conflict (profile_slug, id) do nothing;
end;
$$;
