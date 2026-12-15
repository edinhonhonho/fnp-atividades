import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronsRight, CircleDot, Clock, CornerLeftUp, Flag, Plus, Tag, Trash2, User } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import { STATUSES, type Task } from "../lib/types";
import { AUTO_KEY, autoStatusOn, leavesUnder } from "../lib/tree";
import { fmtHours } from "../lib/dates";
import { HoursInput, PropValue } from "./props";
import { displayName } from "./ui";
import "./peek.css";

/** Painel lateral de detalhe, no estilo "side peek" do Notion. */
export function TaskPeek({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { tasks, updateTask, deleteTask, createTask, profileById, me, childrenOf, seeAll } = useWorkspace();
  const [novo, setNovo] = useState("");
  const [auto, setAuto] = useState(autoStatusOn);
  const t = tasks.find((x) => x.id === id);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key !== "Escape" || document.querySelector(".pop")) return; (document.activeElement as HTMLElement | null)?.blur?.(); onClose(); };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => { if (!t) onClose(); }, [t, onClose]);
  if (!t) return null;

  const kids = childrenOf.get(t.id) ?? [];
  const pai = t.parent_id ? tasks.find((x) => x.id === t.parent_id) : null;
  const folhas = leavesUnder(t.id, childrenOf);
  const feitas = folhas.filter((x) => x.status === "done").length;
  const addSub = async () => {
    const v = novo.trim();
    if (!v) return;
    setNovo("");
    await createTask({ title: v, parent_id: t.id, assignee_ids: seeAll ? t.assignee_ids : me ? [me.id] : [] });
  };

  return (
    <>
      <div className="peek-scrim" onClick={onClose} />
      <aside className="peek" aria-label="Detalhes da atividade">
        <div className="peek-top">
          <button className="pk-close" onClick={onClose} title="Fechar (Esc)"><ChevronsRight size={16} />Fechar<kbd className="kbd">Esc</kbd></button>
          <span className="grow" />
          <div className="pk-delwrap">
            <button className="pk-del" onClick={() => setConfirm((v) => !v)} title="Excluir atividade"><Trash2 size={15} />Excluir</button>
            {confirm && (
              <div className="pk-confirm" role="alertdialog">
                <b>Excluir esta atividade?</b>
                <span>Ela some para toda a equipe e não dá para desfazer.</span>
                <div>
                  <button className="pk-cancel" onClick={() => setConfirm(false)}>Cancelar</button>
                  <button className="pk-yes" onClick={() => { void deleteTask(t.id); onClose(); }}><Trash2 size={14} />Excluir</button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="peek-body">
          {pai && (
            <button className="crumb-up" onClick={() => onOpen(pai.id)}><CornerLeftUp size={13} /> {pai.title || "Sem título"}</button>
          )}
          <TitleField task={t} onSave={(v) => updateTask(t.id, { title: v })} />
          <div className="props">
            <Row icon={CircleDot} label="Situação"><PropValue task={t} field="status" className="pv" /></Row>
            <Row icon={Tag} label="Projeto"><PropValue task={t} field="project_id" className="pv" /></Row>
            {seeAll && <Row icon={User} label="Responsável"><PropValue task={t} field="assignee_id" className="pv" /></Row>}
            <Row icon={Flag} label="Prazo"><PropValue task={t} field="due_date" className="pv" /></Row>
            <Row icon={Calendar} label="Início"><PropValue task={t} field="start_date" className="pv" /></Row>
            <Row icon={Calendar} label="Fim"><PropValue task={t} field="end_date" className="pv" /></Row>
            <Row icon={Clock} label="Tempo gasto">
              {kids.length ? (
                <span className="pv hours" title="Soma das subatividades"><b>{fmtHours(t.hours_spent)}</b> <span className="muted">soma das subatividades</span></span>
              ) : (
                <span className="pv hours"><HoursInput task={t} className="pv-in" /> <span className="muted">horas</span></span>
              )}
            </Row>
          </div>
          <div className="tblock subs">
            <div className="tlabel">Subatividades{folhas.length > 0 && <span className="subcount"> · {feitas}/{folhas.length} concluídas</span>}</div>
            {folhas.length > 0 && <div className="subbar"><i style={{ width: `${(feitas / folhas.length) * 100}%` }} /></div>}
            {kids.map((k) => {
              const st = STATUSES.find((s) => s.key === k.status)!;
              return (
                <button key={k.id} className="subrow" onClick={() => onOpen(k.id)}>
                  <span className="sdot" style={{ background: st.color }} title={st.label} />
                  <span className={`snm${k.status === "done" ? " done" : ""}`}>{k.title || "Sem título"}</span>
                  {seeAll && <span className="muted">{k.assignee_ids.map((id) => displayName(profileById.get(id)).split(" ")[0]).join(", ")}</span>}
                </button>
              );
            })}
            <div className="subadd">
              <Plus size={14} />
              <input value={novo} placeholder="Adicionar subatividade (Enter)" onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addSub()} />
            </div>
            {kids.length > 0 && (
              <label className="autost">
                <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); try { localStorage.setItem(AUTO_KEY, e.target.checked ? "1" : "0"); } catch { /* ignora */ } }} />
                A situação das atividades-mãe muda sozinho conforme as subatividades
              </label>
            )}
          </div>
          <TextBlock label="Observações" value={t.notes === MARCA_EXEMPLO ? "" : t.notes} placeholder="Contexto, pendências, links, anotações…" onSave={(v) => updateTask(t.id, { notes: v })} />
          <p className="peek-meta">
            Criada por {displayName(profileById.get(t.created_by ?? ""))} em {new Date(t.created_at).toLocaleDateString("pt-BR")}
            {t.updated_at !== t.created_at && <> · editada {new Date(t.updated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{t.updated_by ? ` por ${displayName(profileById.get(t.updated_by)).split(" ")[0]}` : ""}</>}
          </p>
        </div>
      </aside>
    </>
  );
}

function Row({ icon: Icon, label, children }: { icon: typeof Tag; label: string; children: React.ReactNode }) {
  return (
    <div className="prow">
      <span className="pl"><Icon size={15} />{label}</span>
      <div className="pvw">{children}</div>
    </div>
  );
}

function TitleField({ task, onSave }: { task: Task; onSave: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [v, setV] = useState(task.title);
  useEffect(() => { if (document.activeElement !== ref.current) setV(task.title); }, [task.title]);
  useEffect(() => { if (!task.title) ref.current?.focus(); }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = el.scrollHeight + "px"; } }, [v]);
  return (
    <textarea
      ref={ref}
      className="peek-title"
      rows={1}
      value={v}
      placeholder="Sem título"
      onChange={(e) => setV(e.target.value.replace(/\n/g, ""))}
      onBlur={() => v !== task.title && onSave(v)}
      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
    />
  );
}

function TextBlock({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [v, setV] = useState(value);
  useEffect(() => { if (document.activeElement !== ref.current) setV(value); }, [value]);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = Math.max(64, el.scrollHeight) + "px"; } }, [v]);
  return (
    <div className="tblock">
      <div className="tlabel">{label}</div>
      <textarea ref={ref} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />
    </div>
  );
}
