-- Novo modelo de acesso
--  * Todo mundo tem o mesmo nível: vê e edita tudo (atividades e finanças) da sua gerência.
--  * profiles.gerencia define a gerência da pessoa. Sem gerência indicada, a pessoa não vê nada
--    (exceção: gerente, coordenador e admin sem gerência indicada veem as duas, pois são eles que indicam).
--  * Gerente, coordenador e admin indicam a gerência das pessoas; só admin altera funções.
-- Aplicado no banco (RLS), não só na tela.

alter table public.profiles add column if not exists gerencia text check (gerencia in ('mobilidade', 'meio-ambiente'));

-- Quem já usava o sistema continua na gerência em que estava (gerentes/coordenadores/admin ficam sem gerência = veem as duas).
update public.profiles set gerencia = area where gerencia is null and role = 'membro';

create or replace function public.my_gerencia()
returns text
language sql stable security definer set search_path = public
as $$
  select gerencia from public.profiles where id = auth.uid();
$$;
grant execute on function public.my_gerencia() to authenticated;

-- Pode ver/editar o que pertence à gerência "a"?
create or replace function public.can_area(a text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_fnp() and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and ((p.gerencia is not null and p.gerencia = a) or (p.gerencia is null and p.role <> 'membro'))
  );
$$;
grant execute on function public.can_area(text) to authenticated;

-- Atividades
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (public.can_area(area));
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated with check (public.can_area(area));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated using (public.can_area(area)) with check (public.can_area(area));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (public.can_area(area));

-- Projetos
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated using (public.can_area(area));
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated with check (public.can_area(area));
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated using (public.can_area(area)) with check (public.can_area(area));
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (public.can_area(area) and public.my_role() in ('gerente', 'coordenador', 'admin'));

-- Finanças: seguem a gerência do projeto
drop policy if exists budget_lines_all on public.budget_lines;
create policy budget_lines_all on public.budget_lines for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)))
  with check (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)));
drop policy if exists expenses_all on public.expenses;
create policy expenses_all on public.expenses for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)))
  with check (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)));

-- Perfis: todos se enxergam; cada um edita o próprio; gerente/coordenador/admin editam qualquer um
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (public.is_fnp() and id = auth.uid() and role = 'membro' and gerencia is null);

-- Só gerente/coordenador/admin indicam a gerência; só admin altera a função
create or replace function public.guard_role()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null then
    if new.role is distinct from old.role and coalesce(public.my_role(), '') <> 'admin' then
      raise exception 'Só administradores podem alterar papéis';
    end if;
    if new.gerencia is distinct from old.gerencia and coalesce(public.my_role(), '') not in ('gerente', 'coordenador', 'admin') then
      raise exception 'Só gerentes e coordenadores podem indicar a gerência';
    end if;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
