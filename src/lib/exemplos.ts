/** Atividades de exemplo da Gerência de Mobilidade Urbana (datas relativas ao início do mês atual). */
export const MARCA_EXEMPLO = "Dado de exemplo";

export const EXEMPLOS: { titulo: string; descr: string; status: "todo" | "doing" | "review" | "done"; projeto: string; pessoa: number; ini: number; fim: number; prazo: number; horas: number }[] = [
  { titulo: "Diagnóstico de segurança viária – Recife", descr: "Consolidar dados de sinistros 2021–2025 e mapa de pontos críticos.", status: "doing", projeto: "Mutirão Brasil", pessoa: 0, ini: 0, fim: 18, prazo: 20, horas: 18 },
  { titulo: "Reunião com secretarias de mobilidade", descr: "Alinhar calendário de entregas com as secretarias parceiras.", status: "done", projeto: "AMB", pessoa: 0, ini: 2, fim: 4, prazo: 5, horas: 22 },
  { titulo: "Relatório de velocidades Routes API", descr: "Revisão final do relatório antes do envio.", status: "review", projeto: "Google", pessoa: 0, ini: 3, fim: 16, prazo: 17, horas: 24 },
  { titulo: "Oficina Vital – Campinas", descr: "Preparar roteiro e materiais da oficina.", status: "doing", projeto: "Vital", pessoa: 0, ini: 6, fim: 12, prazo: 13, horas: 22 },
  { titulo: "Planejamento anual da gerência", descr: "Metas e entregas por projeto para o próximo ano.", status: "todo", projeto: "Core FNP", pessoa: 0, ini: 14, fim: 26, prazo: 27, horas: 28 },
  { titulo: "Nota técnica sobre financiamento do transporte", descr: "Custos, receita tarifária e subsídio em municípios selecionados.", status: "doing", projeto: "AMB", pessoa: 1, ini: 0, fim: 20, prazo: 21, horas: 46 },
  { titulo: "Prestação de contas trimestral", descr: "Conferir lançamentos e anexar comprovantes.", status: "review", projeto: "Administrativo", pessoa: 1, ini: 5, fim: 15, prazo: 16, horas: 22 },
  { titulo: "Contratos e convênios", descr: "Acompanhar assinaturas e aditivos em andamento.", status: "doing", projeto: "Administrativo", pessoa: 2, ini: 0, fim: 22, prazo: 23, horas: 44 },
  { titulo: "Levantamento de dados municipais – Mutirão", descr: "Coletar e padronizar dados das cidades participantes.", status: "doing", projeto: "Mutirão Brasil", pessoa: 3, ini: 0, fim: 24, prazo: 25, horas: 62 },
  { titulo: "Encontro de prefeitos – pauta de clima", descr: "Definir temas, convidados e material de apoio.", status: "todo", projeto: "Vital", pessoa: 3, ini: 10, fim: 14, prazo: 15, horas: 20 },
  { titulo: "Apoio técnico AMB", descr: "Respostas a demandas técnicas da associação.", status: "done", projeto: "AMB", pessoa: 3, ini: 1, fim: 6, prazo: 6, horas: 20 },
  { titulo: "Diagnósticos de ameaças climáticas", descr: "Mapear riscos climáticos por município.", status: "doing", projeto: "Mutirão Brasil", pessoa: 4, ini: 0, fim: 23, prazo: 24, horas: 82 },
  { titulo: "Relatório institucional", descr: "Texto e dados do relatório anual de atividades.", status: "todo", projeto: "Core FNP", pessoa: 4, ini: 8, fim: 22, prazo: 22, horas: 34 },
  { titulo: "Painel de velocidades por município", descr: "Espacializar dados da Routes API em H3 para as capitais.", status: "doing", projeto: "Google", pessoa: 5, ini: 0, fim: 21, prazo: 22, horas: 96 },
  { titulo: "Acompanhamento de editais de mobilidade", descr: "Acompanhar editais, prêmios e sinais para a equipe.", status: "todo", projeto: "Core FNP", pessoa: 5, ini: 15, fim: 25, prazo: 26, horas: 0 },
];

/** Subatividades de exemplo: `pai` é o índice em EXEMPLOS. As horas da mãe passam a ser a soma das filhas. */
export const SUBEXEMPLOS: { pai: number; titulo: string; status: "todo" | "doing" | "review" | "done"; pessoa: number; ini: number; fim: number; prazo: number; horas: number }[] = [
  { pai: 0, titulo: "Coletar dados de sinistros 2021–2025", status: "done", pessoa: 0, ini: 0, fim: 5, prazo: 6, horas: 6 },
  { pai: 0, titulo: "Mapear pontos críticos", status: "doing", pessoa: 1, ini: 6, fim: 14, prazo: 15, horas: 8 },
  { pai: 0, titulo: "Redigir diagnóstico", status: "todo", pessoa: 0, ini: 14, fim: 18, prazo: 20, horas: 4 },
  { pai: 13, titulo: "Baixar velocidades da Routes API", status: "done", pessoa: 5, ini: 0, fim: 4, prazo: 5, horas: 30 },
  { pai: 13, titulo: "Espacializar em H3", status: "doing", pessoa: 5, ini: 5, fim: 15, prazo: 16, horas: 46 },
  { pai: 13, titulo: "Montar painel por município", status: "todo", pessoa: 5, ini: 15, fim: 21, prazo: 22, horas: 20 },
];
