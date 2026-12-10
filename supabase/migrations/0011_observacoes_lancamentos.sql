-- Lançamentos: coluna de observações
alter table public.expenses add column if not exists remarks text not null default '';

notify pgrst, 'reload schema';
