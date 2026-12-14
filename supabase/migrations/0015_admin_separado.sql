-- Administrador deixa de ser uma função: vira um sinalizador à parte.
--  * Função (o cargo): membro, gerente ou coordenador.
--  * Administrador: quem cuida do sistema; define funções, gerências e quem é administrador.
-- Quem era "admin" continua administrador, com a função "membro".

alter table public.profiles add column if not exists is_admin boolean not null default false;
update public.profiles set is_admin = true where role = 'admin';
update public.profiles set role = 'membro' where role = 'admin';

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('membro', 'gerente', 'coordenador'));

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_admin() to authenticated;

-- Gerentes, coordenadores e administradores indicam gerências e gerenciam projetos
create or replace function public.is_gestor()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select is_admin or role in ('gerente', 'coordenador') from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_gestor() to authenticated;

-- Sem gerência indicada: só gestores veem as duas gerências
create or replace function public.can_area(a text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_fnp() and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and ((p.gerencia is not null and p.gerencia = a) or (p.gerencia is null and (p.is_admin or p.role <> 'membro')))
  );
$$;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.is_fnp() and (id = auth.uid() or public.is_gestor()))
  with check (public.is_fnp());

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (public.can_area(area) and public.is_gestor());

-- Só administradores alteram função e administradores; gestores indicam a gerência
create or replace function public.guard_role()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null then
    if (new.role is distinct from old.role or new.is_admin is distinct from old.is_admin) and not public.is_admin() then
      raise exception 'Só administradores podem alterar funções e administradores';
    end if;
    if new.gerencia is distinct from old.gerencia and not public.is_gestor() then
      raise exception 'Só gerentes, coordenadores e administradores podem indicar a gerência';
    end if;
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
