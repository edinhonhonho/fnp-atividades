-- Visibilidade das atividades
--  * membro  : vê/edita só as atividades em que é responsável (ou que ele mesmo criou)
--  * gerente / admin (coordenação): veem e editam todas
-- Tudo é aplicado no banco (RLS), não só na tela.

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'admin') or assignee_id = auth.uid() or created_by = auth.uid()
  ));

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (public.is_fnp() and (
    public.my_role() in ('gerente', 'admin') or assignee_id = auth.uid() or created_by = auth.uid()
  ))
  with check (public.is_fnp());

-- (tasks_insert e tasks_delete continuam como antes: delete já é restrito a criador/responsável/gerência)

-- A atividade-mãe pode ser de outra pessoa: as horas dela são recalculadas no banco
-- (soma das filhas), mesmo quando quem edita a filha não enxerga a mãe.
create or replace function public.sync_parent_hours()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
begin
  for pid in
    select distinct x from unnest(array[
      case when tg_op in ('UPDATE','INSERT') then new.parent_id end,
      case when tg_op in ('UPDATE','DELETE') then old.parent_id end
    ]) as x where x is not null
  loop
    update public.tasks p
       set hours_spent = coalesce((select round(sum(c.hours_spent)::numeric, 1) from public.tasks c where c.parent_id = pid), 0)
     where p.id = pid
       and exists (select 1 from public.tasks c where c.parent_id = pid)
       and p.hours_spent is distinct from coalesce((select round(sum(c.hours_spent)::numeric, 1) from public.tasks c where c.parent_id = pid), 0);
  end loop;
  return null;
end;
$$;

drop trigger if exists tasks_sync_parent on public.tasks;
create trigger tasks_sync_parent
  after insert or delete or update of hours_spent, parent_id on public.tasks
  for each row execute function public.sync_parent_hours();

notify pgrst, 'reload schema';
