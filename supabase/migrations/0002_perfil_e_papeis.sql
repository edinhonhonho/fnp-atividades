-- FNP · Controle de Atividades
-- 1) Permite que cada pessoa crie o próprio perfil (caso o gatilho de cadastro não tenha rodado).
-- 2) Permite alterar papéis pelo SQL Editor do Supabase (sem usuário logado), mantendo a trava no app.
-- 3) Cria o perfil de quem já tinha feito login antes do banco existir.

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (public.is_fnp() and id = auth.uid() and role = 'membro');

create or replace function public.guard_role()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'Só administradores podem alterar papéis';
  end if;
  return new;
end;
$$;

insert into public.profiles (id, email, full_name, avatar_url)
select u.id, u.email,
       coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
       u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
where lower(u.email) like '%@fnp.org.br'
on conflict (id) do nothing;
