-- Finanças por projeto
--  budget_lines : categorias de uso do valor de cada projeto (orçado por categoria)
--  expenses     : lançamentos, "realizado" (já gasto) ou "planejado" (previsto), cada um numa categoria
-- Só gerente, coordenador e admin enxergam e editam.

create table if not exists public.budget_lines (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  category   text not null default 'Nova categoria',
  amount     numeric(14,2) not null default 0,
  position   double precision not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists budget_lines_project_idx on public.budget_lines(project_id);

create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  line_id     uuid not null references public.budget_lines(id) on delete restrict,
  description text not null default '',
  amount      numeric(14,2) not null default 0,
  date        date,
  status      text not null default 'planejado' check (status in ('realizado', 'planejado')),
  notes       text not null default '',
  created_by  uuid references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists expenses_project_idx on public.expenses(project_id);
create index if not exists expenses_line_idx on public.expenses(line_id);

alter table public.budget_lines enable row level security;
alter table public.expenses enable row level security;

drop policy if exists budget_lines_all on public.budget_lines;
create policy budget_lines_all on public.budget_lines
  for all to authenticated
  using (public.is_fnp() and public.my_role() in ('gerente', 'coordenador', 'admin'))
  with check (public.is_fnp() and public.my_role() in ('gerente', 'coordenador', 'admin'));

drop policy if exists expenses_all on public.expenses;
create policy expenses_all on public.expenses
  for all to authenticated
  using (public.is_fnp() and public.my_role() in ('gerente', 'coordenador', 'admin'))
  with check (public.is_fnp() and public.my_role() in ('gerente', 'coordenador', 'admin'));

grant select, insert, update, delete on public.budget_lines, public.expenses to authenticated;

notify pgrst, 'reload schema';
