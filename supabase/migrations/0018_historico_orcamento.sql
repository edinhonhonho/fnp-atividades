-- Histórico do orçamento por categoria: cada aumento, redução ou transferência fica registrado
-- com valor, motivo, data e autor. O valor atual continua em budget_lines.amount.

create table if not exists public.budget_changes (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  line_id       uuid references public.budget_lines(id) on delete set null,
  line_name     text not null default '',            -- nome da categoria na data (sobrevive à exclusão)
  kind          text not null default 'ajuste' check (kind in ('ajuste', 'transferencia')),
  delta         numeric(14,2) not null,              -- + aumento / − redução (na categoria da linha)
  balance_after numeric(14,2) not null default 0,    -- orçado da categoria depois da mudança
  reason        text not null default '',
  date          date not null default current_date,
  transfer_id   uuid,                                -- liga as duas pontas de uma transferência
  other_line_name text,                              -- na transferência, a outra categoria
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists budget_changes_project_idx on public.budget_changes(project_id, date desc);
create index if not exists budget_changes_line_idx on public.budget_changes(line_id);

alter table public.budget_changes enable row level security;
drop policy if exists budget_changes_all on public.budget_changes;
create policy budget_changes_all on public.budget_changes for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)))
  with check (exists (select 1 from public.projects p where p.id = project_id and public.can_area(p.area)));
grant select, insert, update, delete on public.budget_changes to authenticated;

notify pgrst, 'reload schema';
