import { useState } from "react";
import { Clock, Flag, ListTree, Plus } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { STATUSES, type Status, type Task } from "../lib/types";
import { leavesUnder, rootsOf } from "../lib/tree";
import { fmtHours, fmtShort, isLate } from "../lib/dates";
import { PersonLabel, ProjectTag, StatusPill } from "../components/ui";
import "./board.css";

export function BoardView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { updateTask, createTask, childrenOf, seeAll } = useWorkspace();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ s: Status; i: number } | null>(null);

  const cols = STATUSES.map((s) => ({ ...s, items: rootsOf(tasks).filter((t) => t.status === s.key).sort((a, b) => a.position - b.position) }));

  const drop = (s: Status) => {
    if (!drag || !over) return;
    const col = cols.find((c) => c.key === s)!.items.filter((t) => t.id !== drag);
    const i = Math.min(over.i, col.length);
    const prev = col[i - 1]?.position, next = col[i]?.position;
    const position = prev == null && next == null ? Date.now() : prev == null ? next! - 1024 : next == null ? prev + 1024 : (prev + next) / 2;
    void updateTask(drag, { status: s, position });
    setDrag(null);
    setOver(null);
  };

  return (
    <div className="board">
      {cols.map((c) => (
        <div
          key={c.key}
          className={`bcol${over?.s === c.key ? " over" : ""}`}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            const cards = [...e.currentTarget.querySelectorAll<HTMLElement>(".bcard:not(.dragging)")];
            const i = cards.findIndex((el) => e.clientY < el.getBoundingClientRect().top + el.offsetHeight / 2);
            setOver({ s: c.key, i: i < 0 ? cards.length : i });
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
          onDrop={(e) => { e.preventDefault(); drop(c.key); }}
        >
          <div className="bhead">
            <StatusPill s={c.key} />
            <span className="muted">{c.items.length}</span>
            <span className="grow" />
            <button className="icon" title="Nova atividade" onClick={async () => { const t = await createTask({ status: c.key }); if (t) onOpen(t.id); }}>
              <Plus size={15} />
            </button>
          </div>
          {c.items.map((t, i) => (
            <div key={t.id}>
              {over?.s === c.key && over.i === i && drag !== t.id && <div className="drop-line" />}
              <article
                className={`bcard${drag === t.id ? " dragging" : ""}`}
                draggable
                onDragStart={(e) => { setDrag(t.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.id); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onClick={() => onOpen(t.id)}
              >
                <div className="bt">{t.title || <span className="muted">Sem título</span>}</div>
                <ProjectTag id={t.project_id} />
                <div className="bmeta">
                  {seeAll && <PersonLabel id={t.assignee_id} size={20} short />}
                  <span className="grow" />
                  {(() => { const f = leavesUnder(t.id, childrenOf); return f.length > 0 && <span className="m" title="Subatividades concluídas"><ListTree size={13} />{f.filter((x) => x.status === "done").length}/{f.length}</span>; })()}
                  {t.hours_spent > 0 && <span className="m"><Clock size={13} />{fmtHours(t.hours_spent)}</span>}
                  {t.due_date && (
                    <span className={`m${isLate(t.due_date, t.status) ? " late" : ""}`}>
                      <Flag size={13} />{fmtShort(t.due_date)}
                    </span>
                  )}
                </div>
              </article>
            </div>
          ))}
          {over?.s === c.key && over.i >= c.items.filter((x) => x.id !== drag).length && <div className="drop-line" />}
          <button className="badd" onClick={async () => { const t = await createTask({ status: c.key }); if (t) onOpen(t.id); }}>
            <Plus size={15} /> Nova
          </button>
        </div>
      ))}
    </div>
  );
}
