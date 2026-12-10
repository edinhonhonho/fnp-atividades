-- Situação dos lançamentos: planejado -> enviado para pagamento -> (pagamento atrasado) -> realizado
alter table public.expenses drop constraint if exists expenses_status_check;
alter table public.expenses
  add constraint expenses_status_check check (status in ('planejado', 'enviado', 'atrasado', 'realizado'));

notify pgrst, 'reload schema';
