-- FNP · Controle de Atividades
-- Garante que usuários logados (role "authenticated") enxerguem as tabelas pela API.
-- As regras de quem pode ler/escrever o quê continuam nas políticas (RLS) do 0001.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.projects, public.tasks to authenticated;
grant execute on function public.is_fnp() to anon, authenticated;
grant execute on function public.my_role() to authenticated;

-- Atualiza o cache de esquema da API
notify pgrst, 'reload schema';
