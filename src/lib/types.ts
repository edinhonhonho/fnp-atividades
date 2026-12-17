export type Area = "mobilidade" | "meio-ambiente";
export type Status = "todo" | "doing" | "review" | "done";
export type Role = "membro" | "gerente" | "coordenador";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  area: Area;
  /** Gerência da pessoa: define o que ela enxerga. Sem gerência (e sem ser gestor) = sem acesso. */
  gerencia: Area | null;
  role: Role;
  /** Administrador do sistema (não é uma função): define funções e administradores. */
  is_admin: boolean;
  capacity_hours: number;
  /** % planejado da dedicação por projeto: { projectId: pct } */
  allocation?: Record<string, number> | null;
  active: boolean;
}

export interface Project {
  id: string;
  area: Area;
  name: string;
  color: string;
  position: number;
  archived: boolean;
}

export interface Task {
  id: string;
  area: Area;
  title: string;
  description: string;
  notes: string;
  status: Status;
  parent_id: string | null;
  project_id: string | null;
  assignee_id: string | null;
  /** Todos os responsáveis; assignee_id é sempre o primeiro. */
  assignee_ids: string[];
  start_date: string | null;
  end_date: string | null;
  due_date: string | null;
  hours_spent: number;
  position: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export const AREAS: { key: Area; label: string; short: string }[] = [
  { key: "mobilidade", label: "Gerência de Mobilidade Urbana", short: "Mobilidade Urbana" },
  { key: "meio-ambiente", label: "Gerência de Meio Ambiente", short: "Meio Ambiente" },
];

export const STATUSES: { key: Status; label: string; color: string; bg: string; fg: string }[] = [
  { key: "todo", label: "A fazer", color: "#9aa3ae", bg: "#eef0f3", fg: "#4b5563" },
  { key: "doing", label: "Em andamento", color: "#1e4784", bg: "#e3ebf7", fg: "#1e4784" },
  { key: "review", label: "Em revisão", color: "#eeaf19", bg: "#fcf1d4", fg: "#7a5500" },
  { key: "done", label: "Concluído", color: "#1c8846", bg: "#ddf1e4", fg: "#156b37" },
];

/** Paleta de projetos derivada do MIV FNP, validada para daltonismo (ordem fixa). */
export const PROJECT_COLORS = ["#2563b0", "#e0a213", "#1c8846", "#8a5cc2", "#d1495b", "#0f9fb0", "#a8702a"];
export const UNALLOCATED = "#d5dae2";

export interface BudgetLine {
  id: string;
  project_id: string;
  category: string;
  amount: number;
  position: number;
  /** exercício financeiro; vazio = pertence ao primeiro exercício do projeto */
  exercise_id?: string | null;
}

/** Registro de uma mudança no orçamento de uma categoria (aumento, redução ou transferência). */
export interface BudgetChange {
  id: string;
  project_id: string;
  line_id: string | null;
  line_name: string;
  kind: "ajuste" | "transferencia";
  delta: number;
  balance_after: number;
  reason: string;
  date: string;
  transfer_id?: string | null;
  other_line_name?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface Exercise {
  id: string;
  project_id: string;
  name: string;
  position: number;
}

export type ExpenseStatus = "planejado" | "realizado";
export type Urgency = "baixa" | "media" | "alta" | "urgente";

export interface Expense {
  id: string;
  project_id: string;
  line_id: string;
  description: string;
  amount: number;
  date: string | null;
  status: ExpenseStatus;
  notes: string;
  assignee_ids: string[];
  urgency: Urgency | null;
  remarks: string;
}

/** Responsáveis da atividade (compatível com linhas antigas, sem assignee_ids). */
export const assigneesOf = (t: Pick<Task, "assignee_id"> & { assignee_ids?: string[] }): string[] => (t.assignee_ids?.length ? t.assignee_ids : t.assignee_id ? [t.assignee_id] : []);
export const normTask = (t: Task): Task => ({ ...t, assignee_ids: assigneesOf(t) });

/** Gerentes, coordenadores e admin: indicam a gerência das pessoas. */
export const isGestor = (p: { role: Role; is_admin?: boolean } | null | undefined) => !!p && (p.role !== "membro" || !!p.is_admin);
/** Gerências que a pessoa pode ver (espelha a regra do banco). */
export const areasOf = (p: Profile | null | undefined): Area[] =>
  !p ? ["mobilidade", "meio-ambiente"] : p.gerencia ? [p.gerencia] : isGestor(p) ? ["mobilidade", "meio-ambiente"] : [];
