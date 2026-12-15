-- Alocação planejada: quanto % da dedicação de cada pessoa é destinado a cada projeto.
-- Guardada como { "<id do projeto>": percentual }. Quem edita: a própria pessoa ou gestores (política já existente em profiles).
alter table public.profiles add column if not exists allocation jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
