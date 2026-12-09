import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronsRight, CircleDot, Clock, Flag, Tag, Trash2, User } from "lucide-react";
import { useWorkspace } from "../lib/store";
import type { Task } from "../lib/types";
import { HoursInput, PropValue } from "./props";
import { displayName } from "./ui";
import "./peek.css";

/** Painel lateral de detalhe, no estilo "side peek" do Notion. */
export function TaskPeek({ id, onClose }: { id: string; onClose: () => void }) {
  const { tasks, updateTask, deleteTask, profileById, me } = useWorkspace();
  const t = tasks.find((x) => x.id === id);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".pop") && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => { if (!t) onClose(); }, [t, onClose]);
  if (!t) return null;

  const canDelete = !me || t.created_by === me.id || t.assignee_id === me.id || me.role !== "membro";

  return (
    <>
      <div className="peek-scrim" onClick={onClose} />
      <aside className="peek" aria-label="Detalhes da atividade">
        <div className="peek-top">
          <button className="tool" onClick={onClose} title="Fechar (Esc)"><ChevronsRight size={17} /></button>
          <span className="grow" />
          {canDelete && <button className="tool" onClick={() => setConfirm(true)}><Trash2 size={15} /> Excluir</button>}
        </div>
        <div className="peek-body">
          {confirm && (
            <div className="confirm">
              Excluir esta atividade para toda a equipe?
              <span className="grow" />
              <button className="tool" onClick={() => setConfirm(false)}>Cancelar</button>
              <button className="danger" onClick={() => { void deleteTask(t.id); onClose(); }}>Excluir</button>
            </div>
          )}
          <TitleField task={t} onSave={(v) => updateTask(t.id, { title: v })} />
          <div className="props">
            <Row icon={CircleDot} label="Status"><PropValue task={t} field="status" className="pv" /></Row>
            <Row icon={Tag} label="Projeto"><PropValue task={t} field="project_id" className="pv" /></Row>
            <Row icon={User} label="Responsável"><PropValue task={t} field="assignee_id" className="pv" /></Row>
            <Row icon={Calendar} label="Início"><PropValue task={t} field="start_date" className="pv" /></Row>
            <Row icon={Calendar} label="Fim"><PropValue task={t} field="end_date" className="pv" /></Row>
            <Row icon={Flag} label="Prazo"><PropValue task={t} field="due_date" className="pv" /></Row>
            <Row icon={Clock} label="Tempo gasto">
              <span className="pv hours"><HoursInput task={t} className="pv-in" /> <span className="muted">horas</span></span>
            </Row>
          </div>
          <TextBlock label="Descrição" value={t.description} placeholder="O que precisa ser feito, entregas, contexto…" onSave={(v) => updateTask(t.id, { description: v })} />
          <TextBlock label="Observação" value={t.notes} placeholder="Pendências, links, anotações…" onSave={(v) => updateTask(t.id, { notes: v })} />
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
