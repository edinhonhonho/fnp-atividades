import type { Profile, Project, Task, Status } from "./types";
import { DAY, toISO, todayT } from "./dates";

const ALOC: Record<string, Record<string, number>> = {
  "u-joao": { "p-mut": 40, "p-amb": 30, "p-core": 30 },
  "u-lucas": { "p-goo": 70, "p-amb": 30 },
  "u-mayumi": { "p-mut": 60, "p-vit": 40 },
  "u-isabela": { "p-vit": 50, "p-core": 50 },
  "u-santiago": { "p-goo": 50, "p-mut": 50 },
  "u-edinho": { "p-goo": 60, "p-amb": 20, "p-core": 20 },
};

/** Dados fictícios para o modo demonstração (quando o Supabase não está configurado). */
export function demoData() {
  const people: [string, string][] = [
    ["u-joao", "João Lucas"],
    ["u-lucas", "Lucas"],
    ["u-mayumi", "Mayumi"],
    ["u-isabela", "Isabela"],
    ["u-santiago", "Santiago"],
    ["u-edinho", "Edinho"],
  ];
  const profiles: Profile[] = people.map(([id, name], i) => ({
    id,
    email: `${name.split(" ")[0].toLowerCase()}@fnp.org.br`,
    full_name: name,
    avatar_url: null,
    area: "mobilidade",
    gerencia: i === 0 || id === "u-edinho" ? null : "mobilidade",
    role: i === 0 ? "gerente" : "membro",
    is_admin: id === "u-edinho",
    capacity_hours: 40,
    allocation: ALOC[id] ?? {},
    active: true,
  }));
  const pj = (id: string, name: string, color: string, position: number): Project => ({ id, area: "mobilidade", name, color, position, archived: false });
  const projects: Project[] = [
    pj("p-mut", "Mutirão Brasil", "#1c8846", 0),
    pj("p-amb", "AMB", "#2563b0", 1),
    pj("p-goo", "Google", "#e0a213", 2),
    pj("p-vit", "Vital", "#d1495b", 3),
    pj("p-core", "Core FNP", "#0f9fb0", 4),
    { id: "p-clima", area: "meio-ambiente", name: "Clima e adaptação", color: "#1c8846", position: 5, archived: false },
  ];
  const T = todayT();
  const n = new Date(T);
  const m0 = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1);
  const d = (k: number) => toISO(m0 + k * DAY);
  let seq = 0;
  const task = (title: string, project: string, who: string, status: Status, s: number, e: number, due: number | null, h: number, description = ""): Task => ({
    id: `t-${++seq}`,
    area: "mobilidade",
    title,
    description,
    notes: "",
    status,
    parent_id: null,
    project_id: project,
    assignee_id: who,
    assignee_ids: who ? [who] : [],
    start_date: d(s),
    end_date: d(e),
    due_date: due == null ? null : d(due),
    hours_spent: h,
    position: seq,
    created_by: who,
    updated_by: null,
    created_at: new Date(m0 + s * DAY).toISOString(),
    updated_at: new Date(m0 + s * DAY).toISOString(),
  });
  const tasks: Task[] = [
    task("Diagnóstico de segurança viária – Recife", "p-mut", "u-joao", "doing", 0, 18, 20, 18, "Consolidar dados de sinistros 2021–2025 e mapa de pontos críticos."),
    task("Reunião com secretarias de mobilidade", "p-amb", "u-joao", "done", 2, 4, 5, 22),
    task("Relatório de velocidades Routes API", "p-goo", "u-joao", "review", 3, 16, 17, 24),
    task("Oficina Vital – Campinas", "p-vit", "u-joao", "doing", 6, 12, 13, 22),
    task("Planejamento anual da gerência", "p-core", "u-joao", "todo", 14, 26, 27, 28),
    task("Nota técnica sobre financiamento do transporte", "p-amb", "u-lucas", "doing", 0, 20, 21, 46),
    task("Prestação de contas trimestral", "p-core", "u-lucas", "review", 5, 15, 16, 22),
    task("Contratos e convênios", "p-core", "u-mayumi", "doing", 0, 22, 23, 44),
    task("Levantamento de dados municipais – Mutirão", "p-mut", "u-isabela", "doing", 0, 24, 25, 62),
    task("Encontro de prefeitos – pauta de clima", "p-vit", "u-isabela", "todo", 10, 14, 15, 20),
    task("Apoio técnico AMB", "p-amb", "u-isabela", "done", 1, 6, 6, 20),
    task("Diagnósticos de ameaças climáticas", "p-mut", "u-santiago", "doing", 0, 23, 24, 82),
    task("Relatório institucional", "p-core", "u-santiago", "todo", 8, 22, 22, 34),
    task("Painel de velocidades por município", "p-goo", "u-edinho", "doing", 0, 21, T > m0 + 10 * DAY ? 9 : 22, 96, "Espacializar dados da Routes API em H3 para as capitais."),
    task("Radar de editais de mobilidade", "p-core", "u-edinho", "todo", 15, 25, 26, 0),
  ];
  // subatividades de exemplo (a mãe soma as horas das filhas)
  const sub = (pai: string, title: string, who: string, status: Status, s: number, e: number, due: number, h: number) => {
    const m = tasks.find((x) => x.id === pai)!;
    const t = task(title, m.project_id!, who, status, s, e, due, h);
    t.parent_id = pai;
    tasks.push(t);
  };
  sub("t-1", "Coletar dados de sinistros 2021–2025", "u-joao", "done", 0, 5, 6, 6);
  sub("t-1", "Mapear pontos críticos", "u-lucas", "doing", 6, 14, 15, 8);
  sub("t-1", "Redigir diagnóstico", "u-joao", "todo", 14, 18, 20, 4);
  sub("t-14", "Baixar velocidades da Routes API", "u-edinho", "done", 0, 4, 5, 30);
  sub("t-14", "Espacializar em H3", "u-edinho", "doing", 5, 15, 16, 46);
  sub("t-14", "Montar painel por município", "u-edinho", "todo", 15, 21, 22, 20);
  for (const pai of ["t-1", "t-14"]) {
    const k = tasks.filter((x) => x.parent_id === pai);
    const m = tasks.find((x) => x.id === pai)!;
    m.hours_spent = k.reduce((a, x) => a + x.hours_spent, 0);
  }
  return { profiles, projects, tasks };
}
