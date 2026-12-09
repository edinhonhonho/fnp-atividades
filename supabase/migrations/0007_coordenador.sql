-- Nova função "coordenador": enxerga tudo (como o gerente), mas não administra funções.
--   membro      : só as atividades em que é responsável
--   gerente     : visão geral da equipe
--   coordenador : visão geral da equipe
--   admin       : visão geral + altera a função de cada pessoa

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('membro', 'gerente', 'coordenador', 'admin'));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'coordenador', 'admin') or assignee_id = auth.uid() or created_by = auth.uid()
  ));

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'coordenador', 'admin') or assignee_id = auth.uid() or created_by = auth.uid()
  ))
  with check (public.is_fnp());

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (public.is_fnp() and (created_by = auth.uid() or assignee_id = auth.uid() or public.my_role() in ('gerente', 'coordenador', 'admin')));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.is_fnp() and (id = auth.uid() or public.my_role() in ('gerente', 'coordenador', 'admin')))
  with check (public.is_fnp());

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects
  for delete to authenticated using (public.is_fnp() and public.my_role() in ('gerente', 'coordenador', 'admin'));

notify pgrst, 'reload schema';
