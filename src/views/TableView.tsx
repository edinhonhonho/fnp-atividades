import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Calendar, Check, ChevronDown, ChevronRight, CircleDot, Clock, CornerDownRight, FileText, Flag, Layers, Maximize2, Plus, Tag, Type, User } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { type Task } from "../lib/types";
import { fmtHours } from "../lib/dates";
import { flatten, leavesUnder, rootsOf } from "../lib/tree";
import { ColResize, useColWidths } from "../components/colresize";
import { displayName, PersonLabel, Popover, ProjectTag, StatusPill, usePop, whoColWidth } from "../components/ui";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import { HoursInput, NotesInput, PropValue } from "../components/props";
import "./table.css";

const ORDEM_SIT: Task["status"][] = ["doing", "review", "todo", "done"];
type Key = "title" | "status" | "project_id" | "assignee_id" | "start_date" | "end_date" | "due_date" | "hours_spent" | "notes";
const COLS: { k: Key; l: string; icon: typeof Type; w: number }[] = [
  { k: "assignee_id", l: "Responsável", icon: User, w: 76 },
  { k: "title", l: "Atividade", icon: Type, w: 360 },
  { k: "notes", l: "Observações", icon: FileText, w: 240 },
  { k: "status", l: "Situação", icon: CircleDot, w: 135 },
  { k: "project_id", l: "Projeto", icon: Tag, w: 109 },
  { k: "due_date", l: "Prazo", icon: Flag, w: 112 },
  { k: "start_date", l: "Início", icon: Calendar, w: 104 },
  { k: "end_date", l: "Fim", icon: Calendar, w: 104 },
  { k: "hours_spent", l: "Horas", icon: Clock, w: 90 },
];

type GroupKey = "none" | "status" | "project_id" | "assignee_id";
const GROUPS: { k: GroupKey; l: string }[] = [
  { k: "none", l: "Sem agrupamento" },
  { k: "status", l: "Situação" },
  { k: "project_id", l: "Projeto" },
  { k: "assignee_id", l: "Responsável" },
];

export function TableView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { updateTask, createTask, profileById, projectById, projects, profiles, childrenOf, seeAll } = useWorkspace();
  const cols = useMemo(() => (seeAll ? COLS : COLS.filter((c) => c.k !== "assignee_id")), [seeAll]);
  const span = cols.length + 1;
  const whoW = whoColWidth(Math.max(0, ...tasks.map((t) => t.assignee_ids.length)));
  const cw = useColWidths("f.cw.tabela3", useMemo(() => Object.fromEntries(COLS.map((c) => [c.k, c.w])), []));
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const kidsVis = useMemo(() => { const ids = new Set(tasks.map((t) => t.id)); const m = new Map<string, Task[]>(); for (const [k, l] of childrenOf) if (ids.has(k)) m.set(k, l.filter((x) => ids.has(x.id))); return m; }, [tasks, childrenOf]);
  const toggleFold = (id: string) => setFolded((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [groupBy, setGroupBy] = useState<GroupKey>(() => { try { const v = localStorage.getItem("f.group"); return v === "status" || v === "project_id" || (v === "assignee_id" && seeAll) ? v : "none"; } catch { return "none"; } });
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const gpop = usePop();
  const pickGroup = (g: GroupKey) => { setGroupBy(g); setCollapsed(new Set()); gpop.close(); try { localStorage.setItem("f.group", g); } catch { /* ignora */ } };
  const [sort, setSort] = useState<{ k: Key; d: 1 | -1 }>({ k: "due_date", d: 1 });

  const rows = useMemo(() => {
    const val = (t: Task): string | number => {
      switch (sort.k) {
        case "status": return ORDEM_SIT.indexOf(t.status);
        case "project_id": return (projectById.get(t.project_id ?? "")?.name ?? "￿").toLowerCase();
        case "assignee_id": return t.assignee_id ? displayName(profileById.get(t.assignee_id)).toLowerCase() : "￿";
        case "hours_spent": return t.hours_spent;
        case "notes": return (t.notes === MARCA_EXEMPLO ? "" : t.notes).toLowerCase() || "￿";
        case "title": return t.title.toLowerCase() || "￿";
        default: return t[sort.k] ?? "￿";
      }
    };
    return rootsOf(tasks).sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.d;
    });
  }, [tasks, sort, profileById, projectById]);

  const total = tasks.filter((t) => !kidsVis.get(t.id)?.length).reduce((s, t) => s + (+t.hours_spent || 0), 0);
  const add = async (prefill: Partial<Task> = {}) => {
    const t = await createTask(prefill);
    if (t && prefill.parent_id) setFolded((c) => { const n = new Set(c); n.delete(prefill.parent_id!); return n; });
    if (t) setTimeout(() => document.querySelector<HTMLInputElement>(`[data-title="${t.id}"]`)?.focus(), 30);
  };

  const addRef = useRef(add);
  addRef.current = add;

  // grupos na ordem natural de cada propriedade; só aparecem os que têm atividades
  const groups = useMemo(() => {
    if (groupBy === "none") return [{ key: "all", value: null as string | null, rows }];
    const val = (t: Task) => (groupBy === "status" ? t.status : groupBy === "project_id" ? t.project_id : t.assignee_id);
    const order: (string | null)[] =
      groupBy === "status" ? ORDEM_SIT
      : groupBy === "project_id" ? [...projects].sort((a, b) => a.position - b.position).map((p) => p.id).concat([null as unknown as string])
      : [...profiles].sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR")).map((p) => p.id).concat([null as unknown as string]);
    const by = new Map<string | null, Task[]>();
    for (const t of rows) {
      const k = (val(t) ?? null) as string | null;
      by.set(k, [...(by.get(k) ?? []), t]);
    }
    const known = new Set(order);
    const extra = [...by.keys()].filter((k) => !known.has(k));
    return [...order, ...extra].filter((k) => by.has(k)).map((k) => ({ key: String(k), value: k, rows: by.get(k)! }));
  }, [rows, groupBy, projects, profiles]);

  const toggle = (key: string) => setCollapsed((c) => { const n = new Set(c); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const prefillFor = (value: string | null): Partial<Task> =>
    groupBy === "status" ? { status: (value ?? "todo") as Task["status"] } : groupBy === "project_id" ? { project_id: value } : groupBy === "assignee_id" ? { assignee_id: value } : {};
  const groupLabel = (value: string | null) =>
    groupBy === "status" ? <StatusPill s={value as Task["status"]} /> : groupBy === "project_id" ? <ProjectTag id={value} /> : <PersonLabel id={value} />;

  const renderRow = ({ t, depth, kids }: { t: Task; depth: number; kids: number }) => {
    const folha = leavesUnder(t.id, childrenOf);
    const feitas = folha.filter((x) => x.status === "done").length;
    return (
    <tr key={t.id} className={depth ? "sub" : ""}>
      {seeAll && <td><PropValue task={t} field="assignee_id" /></td>}
      <td className="c-title">
        <div className="ct" style={{ paddingLeft: depth * 20 }}>
        <span className="tw">
          {kids ? (
            <button className="fold" onClick={() => toggleFold(t.id)} aria-label={folded.has(t.id) ? "Expandir" : "Recolher"}>
              {folded.has(t.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
          ) : depth ? <CornerDownRight size={13} className="elb" /> : null}
        </span>
        <input
          data-title={t.id}
          className="title-in"
          defaultValue={t.title}
          key={t.title}
          placeholder="Sem título"
          onBlur={(e) => e.target.value !== t.title && updateTask(t.id, { title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            (e.target as HTMLInputElement).blur();
            // Enter: salva e já abre uma nova atividade logo abaixo, no mesmo nível, projeto e grupo
            if (!e.shiftKey && (e.target as HTMLInputElement).value.trim()) void add({ parent_id: t.parent_id, project_id: t.project_id, status: t.status, assignee_id: t.assignee_id, assignee_ids: t.assignee_ids });
          }}
        />
        {folha.length > 0 && <span className="prog" title={`${feitas} de ${folha.length} subatividades concluídas`}>{feitas}/{folha.length}</span>}
        </div>
        <span className="row-act">
          <button className="open-btn" onClick={() => add({ parent_id: t.id })} title="Nova subatividade">
            <Plus size={13} /> Sub
          </button>
          <button className="open-btn" onClick={() => onOpen(t.id)} title="Abrir">
            <Maximize2 size={13} /> Abrir
          </button>
        </span>
      </td>
      <td><NotesInput task={t} className="notes-in" /></td>
      <td><PropValue task={t} field="status" /></td>
      <td><PropValue task={t} field="project_id" /></td>
      <td><PropValue task={t} field="due_date" /></td>
      <td><PropValue task={t} field="start_date" /></td>
      <td><PropValue task={t} field="end_date" /></td>
      <td>{kids ? <span className="hours-sum" title="Soma das subatividades">{t.hours_spent ? fmtHours(t.hours_spent) : ""}</span> : <HoursInput task={t} className="hours-in" />}</td>
      <td />
    </tr>
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector(".dlg, .pop, .peek")) return;
      e.preventDefault();
      void addRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const current = GROUPS.find((g) => g.k === groupBy) ?? GROUPS[0]!;
  return (
    <div className="tbl-scroll">
      <div className="tbl-bar">
        <button className={`chip${groupBy !== "none" ? " on" : ""}`} onClick={(e) => gpop.open(e)}>
          <Layers size={14} /> {groupBy === "none" ? "Agrupar" : `Agrupado por ${current.l.toLowerCase()}`} <ChevronDown size={13} />
        </button>
        {gpop.anchor && (
          <Popover anchor={gpop.anchor} onClose={gpop.close} width={220}>
            <div className="pop-label">Agrupar por</div>
            {GROUPS.filter((g) => seeAll || g.k !== "assignee_id").map((g) => (
              <button key={g.k} className="opt" onClick={() => pickGroup(g.k)}>
                {g.l}
                {g.k === groupBy && <Check className="ck" />}
              </button>
            ))}
          </Popover>
        )}
      </div>
      <table className={`dbt${seeAll ? " who-first" : ""}`}>
        <colgroup>{cols.map((c) => <col key={c.k} style={{ width: c.k === "assignee_id" ? whoW : cw.w[c.k] ?? c.w }} />)}<col /></colgroup>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.k} title={c.k === "assignee_id" ? c.l : undefined} onClick={() => setSort((s) => ({ k: c.k, d: s.k === c.k ? (s.d === 1 ? -1 : 1) : 1 }))}>
                <span className="th-in">
                  <c.icon size={14} />
                  {c.k !== "assignee_id" && c.l}
                  {sort.k === c.k && (sort.d === 1 ? <ArrowUp size={13} className="srt" /> : <ArrowDown size={13} className="srt" />)}
                </span>
                <ColResize k={c.k} cw={cw} />
              </th>
            ))}
            <th />
          </tr>
        </thead>
        {groupBy === "none" ? (
          <tbody>
            {flatten(rows, kidsVis, folded).map(renderRow)}
            <tr className="add-row">
              <td colSpan={span}>
                <button onClick={() => add()}><Plus size={15} /> Nova atividade <kbd className="kbd">N</kbd></button>
              </td>
            </tr>
          </tbody>
        ) : (
          groups.map((g) => {
            const closed = collapsed.has(g.key);
            const hrs = flatten(g.rows, kidsVis, new Set()).filter((r) => !r.kids).reduce((s, r) => s + (+r.t.hours_spent || 0), 0);
            return (
              <tbody key={g.key} className="grp">
                <tr className="grp-head">
                  <td colSpan={span}>
                    <div className="grp-in">
                      <button className="grp-tg" onClick={() => toggle(g.key)} aria-label={closed ? "Expandir grupo" : "Recolher grupo"}>
                        {closed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {groupLabel(g.value)}
                      <span className="muted">{g.rows.length}</span>
                      <span className="muted grp-h">{fmtHours(hrs)}</span>
                    </div>
                  </td>
                </tr>
                {!closed && flatten(g.rows, kidsVis, folded).map(renderRow)}
                {!closed && (
                  <tr className="add-row">
                    <td colSpan={span}>
                      <button onClick={() => add(prefillFor(g.value))}><Plus size={15} /> Nova atividade</button>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })
        )}
        <tfoot>
          <tr>
            <td className="muted" colSpan={seeAll ? 2 : 1}>{rows.length} {rows.length === 1 ? "atividade" : "atividades"}</td>
            <td colSpan={cols.length - 1 - (seeAll ? 2 : 1)} />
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
