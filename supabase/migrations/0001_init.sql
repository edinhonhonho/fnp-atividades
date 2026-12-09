-- FNP · Controle de Atividades
-- Schema inicial: perfis, projetos e atividades, com acesso restrito a contas @fnp.org.br.

-- ---------------------------------------------------------------------------
-- Domínio permitido
-- ---------------------------------------------------------------------------
create or replace function public.is_fnp()
returns boolean
language sql stable
as $$
  select coalesce(lower(auth.jwt() ->> 'email') like '%@fnp.org.br', false);
$$;

-- ---------------------------------------------------------------------------
-- Perfis (um por usuário do Supabase Auth)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  email           text not null,
  full_name       text,
  avatar_url      text,
  area            text not null default 'mobilidade' check (area in ('mobilidade', 'meio-ambiente')),
  role            text not null default 'membro'     check (role in ('membro', 'gerente', 'admin')),
  capacity_hours  numeric(5,1) not null default 40 check (capacity_hours between 0 and 80),
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set full_name  = excluded.full_name,
        avatar_url = excluded.avatar_url;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.my_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Projetos / frentes de atuação
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  area        text not null default 'mobilidade' check (area in ('mobilidade', 'meio-ambiente')),
  name        text not null check (length(trim(name)) > 0),
  color       text not null default '#2563b0',
  position    integer not null default 0,
  archived    boolean not null default false,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists projects_area_idx on public.projects(area);

-- ---------------------------------------------------------------------------
-- Atividades
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  area         text not null default 'mobilidade' check (area in ('mobilidade', 'meio-ambiente')),
  title        text not null default '',
  description  text not null default '',
  notes        text not null default '',
  status       text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  project_id   uuid references public.projects(id) on delete set null,
  assignee_id  uuid references public.profiles(id) on delete set null,
  start_date   date,
  end_date     date,
  due_date     date,
  hours_spent  numeric(7,1) not null default 0 check (hours_spent >= 0),
  position     double precision not null default 0,
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists tasks_area_idx      on public.tasks(area);
create index if not exists tasks_assignee_idx  on public.tasks(assignee_id);
create index if not exists tasks_project_idx   on public.tasks(project_id);

create or replace function public.touch_task()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch
  before update on public.tasks
  for each row execute function public.touch_task();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.tasks    enable row level security;

-- Perfis: toda a equipe vê todos; cada um edita o próprio; gerente/admin editam qualquer um
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (public.is_fnp());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.is_fnp() and (id = auth.uid() or public.my_role() in ('gerente', 'admin')))
  with check (public.is_fnp());

-- Quem não é admin não pode mudar o próprio papel
create or replace function public.guard_role()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role and coalesce(public.my_role(), '') <> 'admin' then
    raise exception 'Só administradores podem alterar papéis';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_role();

-- Projetos: toda a equipe vê, cria e edita; só gerente/admin excluem
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects
  for select to authenticated using (public.is_fnp());

drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects
  for insert to authenticated with check (public.is_fnp());

drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects
  for update to authenticated using (public.is_fnp()) with check (public.is_fnp());

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects
  for delete to authenticated using (public.is_fnp() and public.my_role() in ('gerente', 'admin'));

-- Atividades: toda a equipe vê, cria e edita; exclui quem criou, o responsável ou gerente/admin
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated using (public.is_fnp());

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated with check (public.is_fnp());

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated using (public.is_fnp()) with check (public.is_fnp());

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (public.is_fnp() and (created_by = auth.uid() or assignee_id = auth.uid() or public.my_role() in ('gerente', 'admin')));

-- ---------------------------------------------------------------------------
-- Tempo real
-- ---------------------------------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.tasks;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.projects; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;

-- ---------------------------------------------------------------------------
-- Projetos iniciais da Gerência de Mobilidade Urbana
-- ---------------------------------------------------------------------------
insert into public.projects (area, name, color, position, created_by)
select 'mobilidade', v.name, v.color, v.pos, null
from (values
  ('Mutirão Brasil', '#1c8846', 0),
  ('AMB',            '#2563b0', 1),
  ('Google',         '#e0a213', 2),
  ('Vital',          '#d1495b', 3),
  ('Administrativo', '#8a5cc2', 4),
  ('Core FNP',       '#0f9fb0', 5)
) as v(name, color, pos)
where not exists (select 1 from public.projects where area = 'mobilidade');
