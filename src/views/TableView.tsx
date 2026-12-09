import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Calendar, CircleDot, Clock, Flag, Maximize2, Plus, Tag, Type, User } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { STATUSES, type Task } from "../lib/types";
import { fmtHours } from "../lib/dates";
import { displayName } from "../components/ui";
import { HoursInput, PropValue } from "../components/props";
import "./table.css";

type Key = "title" | "status" | "project_id" | "assignee_id" | "start_date" | "end_date" | "due_date" | "hours_spent";
const COLS: { k: Key; l: string; icon: typeof Type; w: number }[] = [
  { k: "title", l: "Atividade", icon: Type, w: 360 },
  { k: "status", l: "Status", icon: CircleDot, w: 150 },
  { k: "project_id", l: "Projeto", icon: Tag, w: 170 },
  { k: "assignee_id", l: "Responsável", icon: User, w: 180 },
  { k: "due_date", l: "Prazo", icon: Flag, w: 112 },
  { k: "start_date", l: "Início", icon: Calendar, w: 104 },
  { k: "end_date", l: "Fim", icon: Calendar, w: 104 },
  { k: "hours_spent", l: "Horas", icon: Clock, w: 90 },
];

export function TableView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { updateTask, createTask, profileById, projectById } = useWorkspace();
  const [sort, setSort] = useState<{ k: Key; d: 1 | -1 }>({ k: "due_date", d: 1 });

  const rows = useMemo(() => {
    const val = (t: Task): string | number => {
      switch (sort.k) {
        case "status": return STATUSES.findIndex((s) => s.key === t.status);
        case "project_id": return (projectById.get(t.project_id ?? "")?.name ?? "￿").toLowerCase();
        case "assignee_id": return t.assignee_id ? displayName(profileById.get(t.assignee_id)).toLowerCase() : "￿";
        case "hours_spent": return t.hours_spent;
        case "title": return t.title.toLowerCase() || "￿";
        default: return t[sort.k] ?? "￿";
      }
    };
    return [...tasks].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.d;
    });
  }, [tasks, sort, profileById, projectById]);

  const total = rows.reduce((s, t) => s + (+t.hours_spent || 0), 0);
  const add = async () => {
    const t = await createTask({});
    if (t) setTimeout(() => document.querySelector<HTMLInputElement>(`[data-title="${t.id}"]`)?.focus(), 30);
  };

  return (
    <div className="tbl-scroll">
      <table className="dbt">
        <colgroup>{COLS.map((c) => <col key={c.k} style={{ width: c.w }} />)}<col /></colgroup>
        <thead>
          <tr>
            {COLS.map((c) => (
              <th key={c.k} onClick={() => setSort((s) => ({ k: c.k, d: s.k === c.k ? (s.d === 1 ? -1 : 1) : 1 }))}>
                <span className="th-in">
                  <c.icon size={14} />
                  {c.l}
                  {sort.k === c.k && (sort.d === 1 ? <ArrowUp size={13} className="srt" /> : <ArrowDown size={13} className="srt" />)}
                </span>
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="c-title">
                <input
                  data-title={t.id}
                  className="title-in"
                  defaultValue={t.title}
                  key={t.title}
                  placeholder="Sem título"
                  onBlur={(e) => e.target.value !== t.title && updateTask(t.id, { title: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
                <button className="open-btn" onClick={() => onOpen(t.id)} title="Abrir">
                  <Maximize2 size={13} /> Abrir
                </button>
              </td>
              <td><PropValue task={t} field="status" /></td>
              <td><PropValue task={t} field="project_id" /></td>
              <td><PropValue task={t} field="assignee_id" /></td>
              <td><PropValue task={t} field="due_date" /></td>
              <td><PropValue task={t} field="start_date" /></td>
              <td><PropValue task={t} field="end_date" /></td>
              <td><HoursInput task={t} className="hours-in" /></td>
              <td />
            </tr>
          ))}
          <tr className="add-row">
            <td colSpan={9}>
              <button onClick={add}><Plus size={15} /> Nova atividade</button>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td className="muted">{rows.length} {rows.length === 1 ? "atividade" : "atividades"}</td>
            <td colSpan={6} />
            <td className="sum"><span className="muted">Soma</span> {fmtHours(total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      {!rows.length && (
        <div className="empty">
          <b>Nenhuma atividade aqui</b>
          Crie uma em “Nova atividade” ou ajuste os filtros.
        </div>
      )}
    </div>
  );
}
