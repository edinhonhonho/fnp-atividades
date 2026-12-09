-- Subatividades: cada atividade pode ter um "pai". Ao excluir o pai, as filhas também são excluídas.
alter table public.tasks
  add column if not exists parent_id uuid references public.tasks(id) on delete cascade;

create index if not exists tasks_parent_idx on public.tasks(parent_id);

notify pgrst, 'reload schema';
