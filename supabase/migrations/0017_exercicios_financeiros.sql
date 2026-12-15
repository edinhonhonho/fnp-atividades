-- Exercícios financeiros: dentro de um projeto, controles separados (Ano 1, Ano 2, ...)
-- Cada exercício tem as suas categorias de orçamento (budget_lines.exercise_id); os lançamentos
-- seguem a categoria. Categorias antigas, sem exercício, contam como do primeiro exercício.

create table if not exists public.exercises (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null default 'Novo exercício',
  position   double precision not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists exercises_project_idx on public.exercises(project_id);

alter table public.budget_lines add column if not exists exercise_id uuid references public.exercises(id) on delete restrict;
create index if not exists budget_lines_exercise_idx on public.budget_lines(exercise_id);

alter table public.exercises enable row level security;
drop policy if exists exercises_all on public.exercises;
create policy exercises_all on public.exercises for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)))
  with check (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)));
grant select, insert, update, delete on public.exercises to authenticated;

notify pgrst, 'reload schema';
