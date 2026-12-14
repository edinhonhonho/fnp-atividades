-- Lançamentos passam a ter só duas situações: planejado e realizado (exibido como "Executado").
update public.expenses set status = 'planejado' where status in ('aguardando', 'enviado');

alter table public.expenses drop constraint if exists expenses_status_check;
alter table public.expenses
  add constraint expenses_status_check check (status in ('planejado', 'realizado'));
