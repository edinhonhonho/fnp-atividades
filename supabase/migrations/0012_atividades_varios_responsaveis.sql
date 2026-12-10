-- Atividades com mais de um responsável.
--   assignee_ids : lista completa de responsáveis
--   assignee_id  : continua existindo e sempre espelha o primeiro da lista
-- Rode no SQL Editor do Supabase.

alter table public.tasks add column if not exists assignee_ids uuid[] not null default '{}';

update public.tasks set assignee_ids = array[assignee_id] where assignee_id is not null and assignee_ids = '{}';

create or replace function public.tasks_sync_assignees() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(array_length(new.assignee_ids, 1), 0) = 0 and new.assignee_id is not null then
      new.assignee_ids := array[new.assignee_id];
    elsif coalesce(array_length(new.assignee_ids, 1), 0) > 0 then
      new.assignee_id := new.assignee_ids[1];
    end if;
  else
    if new.assignee_ids is distinct from old.assignee_ids then
      new.assignee_id := new.assignee_ids[1];
    elsif new.assignee_id is distinct from old.assignee_id then
      new.assignee_ids := case when new.assignee_id is null then '{}'::uuid[] else array[new.assignee_id] end;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tasks_sync_assignees on public.tasks;
create trigger tasks_sync_assignees before insert or update on public.tasks
  for each row execute function public.tasks_sync_assignees();

-- quem é um dos responsáveis enxerga e edita a atividade
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'coordenador', 'admin') or assignee_id = auth.uid() or auth.uid() = any(assignee_ids) or created_by = auth.uid()
  ));

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'coordenador', 'admin') or assignee_id = auth.uid() or auth.uid() = any(assignee_ids) or created_by = auth.uid()
  ))
  with check (public.is_fnp());

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (public.is_fnp() and (created_by = auth.uid() or assignee_id = auth.uid() or auth.uid() = any(assignee_ids) or public.my_role() in ('gerente', 'coordenador', 'admin')));

notify pgrst, 'reload schema';
