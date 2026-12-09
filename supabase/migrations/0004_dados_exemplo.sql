-- Atividades · dados de exemplo para a Gerência de Mobilidade Urbana
-- As atividades são distribuídas entre as pessoas que já entraram no sistema e usam as datas do mês atual.
-- Podem ser executadas uma única vez (não duplica). Para remover tudo depois:
--   delete from public.tasks where created_by is null;

with pessoas as (
  select id, row_number() over (order by created_at, email) - 1 as n
  from public.profiles where active
),
total as (select count(*) as c from pessoas),
base as (select date_trunc('month', current_date)::date as m0)
insert into public.tasks
  (area, title, description, notes, status, project_id, assignee_id, start_date, end_date, due_date, hours_spent, position, created_by)
select
  'mobilidade', v.titulo, v.descr, '', v.status,
  (select id from public.projects where area = 'mobilidade' and name = v.projeto limit 1),
  (select id from pessoas where n = v.pessoa % (select c from total)),
  base.m0 + v.ini, base.m0 + v.fim, base.m0 + v.prazo, v.horas, v.pos, null
from base,
(values
  ('Diagnóstico de segurança viária – Recife', 'Consolidar dados de sinistros 2021–2025 e mapa de pontos críticos.', 'doing', 'Mutirão Brasil', 0, 0, 18, 20, 18, 1),
  ('Reunião com secretarias de mobilidade', 'Alinhar calendário de entregas com as secretarias parceiras.', 'done', 'AMB', 0, 2, 4, 5, 22, 2),
  ('Relatório de velocidades Routes API', 'Revisão final do relatório antes do envio.', 'review', 'Google', 0, 3, 16, 17, 24, 3),
  ('Oficina Vital – Campinas', 'Preparar roteiro e materiais da oficina.', 'doing', 'Vital', 0, 6, 12, 13, 22, 4),
  ('Planejamento anual da gerência', 'Metas e entregas por projeto para o próximo ano.', 'todo', 'Core FNP', 0, 14, 26, 27, 28, 5),
  ('Nota técnica sobre financiamento do transporte', 'Custos, receita tarifária e subsídio em municípios selecionados.', 'doing', 'AMB', 1, 0, 20, 21, 46, 6),
  ('Prestação de contas trimestral', 'Conferir lançamentos e anexar comprovantes.', 'review', 'Administrativo', 1, 5, 15, 16, 22, 7),
  ('Contratos e convênios', 'Acompanhar assinaturas e aditivos em andamento.', 'doing', 'Administrativo', 2, 0, 22, 23, 44, 8),
  ('Levantamento de dados municipais – Mutirão', 'Coletar e padronizar dados das cidades participantes.', 'doing', 'Mutirão Brasil', 3, 0, 24, 25, 62, 9),
  ('Encontro de prefeitos – pauta de clima', 'Definir temas, convidados e material de apoio.', 'todo', 'Vital', 3, 10, 14, 15, 20, 10),
  ('Apoio técnico AMB', 'Respostas a demandas técnicas da associação.', 'done', 'AMB', 3, 1, 6, 6, 20, 11),
  ('Diagnósticos de ameaças climáticas', 'Mapear riscos climáticos por município.', 'doing', 'Mutirão Brasil', 4, 0, 23, 24, 82, 12),
  ('Relatório institucional', 'Texto e dados do relatório anual de atividades.', 'todo', 'Core FNP', 4, 8, 22, 22, 34, 13),
  ('Painel de velocidades por município', 'Espacializar dados da Routes API em H3 para as capitais.', 'doing', 'Google', 5, 0, 21, 22, 96, 14),
  ('Radar de editais de mobilidade', 'Acompanhar editais, prêmios e sinais para a equipe.', 'todo', 'Core FNP', 5, 15, 25, 26, 0, 15)
) as v(titulo, descr, status, projeto, pessoa, ini, fim, prazo, horas, pos)
where exists (select 1 from pessoas)
  and not exists (select 1 from public.tasks where area = 'mobilidade' and created_by is null);
