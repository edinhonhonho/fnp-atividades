-- Lançamentos: nova situação "Aguardando parceiros" (no lugar de "Pagamento atrasado"),
-- responsáveis (mais de uma pessoa) e urgência.

-- o que estava como "atrasado" passa para "enviado para pagamento"
update public.expenses set status = 'enviado' where status = 'atrasado';

alter table public.expenses drop constraint if exists expenses_status_check;
alter table public.expenses
  add constraint expenses_status_check check (status in ('planejado', 'aguardando', 'enviado', 'realizado'));

alter table public.expenses add column if not exists assignee_ids uuid[] not null default '{}';
alter table public.expenses add column if not exists urgency text;
alter table public.expenses drop constraint if exists expenses_urgency_check;
alter table public.expenses
  add constraint expenses_urgency_check check (urgency is null or urgency in ('baixa', 'media', 'alta', 'urgente'));

notify pgrst, 'reload schema';
