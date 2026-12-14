import { useEffect, useState } from "react";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import { useWorkspace } from "../lib/store";
import { fmtShort, isLate } from "../lib/dates";
import type { Task } from "../lib/types";
import { DateMenu, PeopleMenu, PeopleStack, Popover, ProjectMenu, ProjectTag, StatusMenu, StatusPill, usePop } from "./ui";

export type DateField = "start_date" | "end_date" | "due_date";

/** Célula clicável que edita uma propriedade da atividade (usada na tabela e no painel). */
export function PropValue({ task, field, className = "cell-btn" }: { task: Task; field: "status" | "project_id" | "assignee_id" | DateField; className?: string }) {
  const { updateTask } = useWorkspace();
  const pop = usePop();
  const set = (patch: Partial<Task>) => {
    pop.close();
    void updateTask(task.id, patch);
  };
  let view: React.ReactNode;
  let menu: React.ReactNode;
  if (field === "status") {
    view = <StatusPill s={task.status} />;
    menu = <StatusMenu value={task.status} onPick={(s) => set({ status: s })} />;
  } else if (field === "project_id") {
    view = <ProjectTag id={task.project_id} />;
    menu = <ProjectMenu value={task.project_id} onPick={(id) => set({ project_id: id })} />;
  } else if (field === "assignee_id") {
    view = <PeopleStack ids={task.assignee_ids} />;
    menu = <PeopleMenu ids={task.assignee_ids} onChange={(ids) => void updateTask(task.id, { assignee_ids: ids })} />;
  } else {
    const v = task[field];
    const late = field === "due_date" && isLate(v, task.status);
    view = v ? <span className={late ? "late" : ""}>{fmtShort(v)}</span> : <span className="muted ph">Vazio</span>;
    menu = <DateMenu value={v} onPick={(d) => set({ [field]: d } as Partial<Task>)} />;
  }
  return (
    <>
      <button className={className} onClick={(e) => { e.stopPropagation(); pop.open(e); }}>
        {view}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={field.endsWith("date") ? 272 : 260}>
          {menu}
        </Popover>
      )}
    </>
  );
}

/** Observação curta da atividade, editável na célula (dados de exemplo aparecem em branco). */
export function NotesInput({ task, className }: { task: Task; className?: string }) {
  const { updateTask } = useWorkspace();
  const atual = task.notes === MARCA_EXEMPLO ? "" : task.notes;
  const [v, setV] = useState(atual);
  useEffect(() => setV(atual), [atual]);
  const commit = () => { const n = v.trim(); if (n !== atual.trim()) void updateTask(task.id, { notes: n }); };
  return (
    <input
      className={className}
      value={v}
      title={v}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(atual); (e.target as HTMLInputElement).blur(); } }}
    />
  );
}

/** Campo numérico de horas com salvamento ao sair. */
export function HoursInput({ task, className }: { task: Task; className?: string }) {
  const { updateTask } = useWorkspace();
  const [v, setV] = useState(String(task.hours_spent || ""));
  useEffect(() => setV(task.hours_spent ? String(task.hours_spent) : ""), [task.hours_spent]);
  const commit = () => {
    const n = Math.max(0, Math.round((parseFloat(v.replace(",", ".")) || 0) * 10) / 10);
    if (n !== task.hours_spent) void updateTask(task.id, { hours_spent: n });
    setV(n ? String(n) : "");
  };
  return (
    <input
      className={className}
      inputMode="decimal"
      placeholder="0"
      value={v}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}
