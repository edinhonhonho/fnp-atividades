import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspace } from "../lib/store";
import type { Task } from "../lib/types";
import { flatten, rootsOf } from "../lib/tree";
import { DAY, MONTHS, isWeekend, toISO, toT, todayT } from "../lib/dates";
import { Avatar, displayName } from "../components/ui";
import "./timeline.css";

type Zoom = "dia" | "semana" | "mes";
const DW: Record<Zoom, number> = { dia: 36, semana: 14, mes: 5 };
const LEFT = 280;

export function TimelineView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { projectById, profileById, updateTask, childrenOf, seeAll } = useWorkspace();
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const kidsVis = useMemo(() => { const ids = new Set(tasks.map((t) => t.id)); const m = new Map<string, Task[]>(); for (const [k, l] of childrenOf) if (ids.has(k)) m.set(k, l.filter((x) => ids.has(x.id))); return m; }, [tasks, childrenOf]);
  const [zoom, setZoom] = useState<Zoom>(() => (localStorage.getItem("tl.zoom") as Zoom) || "semana");
  const [group, setGroup] = useState<"projeto" | "pessoa">(() => (localStorage.getItem("tl.group") as "projeto") || "projeto");
  const groupBy: "projeto" | "pessoa" = seeAll ? group : "projeto";
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ id: string; mode: "move" | "l" | "r"; x0: number; dd: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const dw = DW[zoom];
  const T0 = todayT();

  useEffect(() => localStorage.setItem("tl.zoom", zoom), [zoom]);
  useEffect(() => localStorage.setItem("tl.group", group), [group]);

  const { lo, days } = useMemo(() => {
    let lo = T0 - 21 * DAY, hi = T0 + 70 * DAY;
    for (const t of tasks) for (const s of [t.start_date, t.end_date, t.due_date]) {
      const v = toT(s);
      if (v != null) { lo = Math.min(lo, v - 10 * DAY); hi = Math.max(hi, v + 21 * DAY); }
    }
    lo -= ((new Date(lo).getUTCDay() + 6) % 7) * DAY;
    return { lo, days: Math.round((hi - lo) / DAY) + 1 };
  }, [tasks, T0]);
  const W = days * dw;
  const x = (t: number) => ((t - lo) / DAY) * dw;

  const scrollToday = () => scroller.current?.scrollTo({ left: Math.max(0, x(T0) - 240), behavior: "smooth" });
  const scrollBy = (dir: number) => { const el = scroller.current; if (el) el.scrollBy({ left: dir * Math.max(240, (el.clientWidth - LEFT) * 0.5), behavior: "smooth" }); };
  // arrastar o fundo para navegar na horizontal
  const pan = useRef<{ x0: number; l0: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const onPanDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".tl-bar, .tl-left, button, .tl-due")) return;
    pan.current = { x0: e.clientX, l0: scroller.current?.scrollLeft ?? 0 };
    setPanning(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPanMove = (e: React.PointerEvent) => { if (pan.current && scroller.current) scroller.current.scrollLeft = pan.current.l0 - (e.clientX - pan.current.x0); };
  const onPanUp = () => { pan.current = null; setPanning(false); };
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = Math.max(0, x(T0) - 240); }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of rootsOf(tasks)) {
      const k = (groupBy === "projeto" ? t.project_id : t.assignee_id) ?? "";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(t);
    }
    const label = (k: string) => (groupBy === "projeto" ? projectById.get(k)?.name ?? "Sem projeto" : k ? displayName(profileById.get(k)) : "Sem responsável");
    return [...m.entries()]
      .map(([k, list]) => ({ k, label: label(k), list: list.sort((a, b) => (a.start_date ?? a.due_date ?? "￿").localeCompare(b.start_date ?? b.due_date ?? "￿")) }))
      .sort((a, b) => (a.k ? 0 : 1) - (b.k ? 0 : 1) || a.label.localeCompare(b.label));
  }, [tasks, groupBy, projectById, profileById]);

  // cabeçalho
  const header = useMemo(() => {
    const months: { left: number; w: number; label: string }[] = [];
    for (let t = lo; t < lo + days * DAY; ) {
      const d = new Date(t);
      const end = Math.min(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1), lo + days * DAY);
      months.push({ left: x(t), w: ((end - t) / DAY) * dw, label: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` });
      t = end;
    }
    const ticks: { left: number; w: number; label: string; we?: boolean }[] = [];
    for (let i = 0; i < days; i++) {
      const t = lo + i * DAY, d = new Date(t);
      if (zoom === "dia") ticks.push({ left: i * dw, w: dw, label: String(d.getUTCDate()), we: isWeekend(t) });
      else if (zoom === "semana" && d.getUTCDay() === 1) ticks.push({ left: i * dw, w: 7 * dw, label: String(d.getUTCDate()) });
    }
    return { months, ticks };
  }, [lo, days, dw, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // arrastar barras
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => setDrag((d) => d && { ...d, dd: Math.round((e.clientX - d.x0) / dw) });
    const up = () => {
      setDrag((d) => {
        if (d && d.dd) {
          const t = tasks.find((x) => x.id === d.id);
          if (t) {
            const s = toT(t.start_date) ?? toT(t.end_date)!, e = toT(t.end_date) ?? s;
            const ns = d.mode === "r" ? s : s + d.dd * DAY;
            const ne = d.mode === "l" ? e : e + d.dd * DAY;
            void updateTask(t.id, { start_date: toISO(Math.min(ns, ne)), end_date: toISO(Math.max(ns, ne)) });
          }
        } else if (d && !d.dd && d.mode === "move") onOpen(d.id);
        return null;
      });
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up, { once: true });
    return () => removeEventListener("pointermove", move);
  }, [drag?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Mãe: a barra cobre do início da primeira filha ao fim da última (calculado, não editável). */
  const span = (t: Task): [number, number] | null => {
    let lo: number | null = null, hi: number | null = null;
    const walk = (x: Task) => {
      const k = kidsVis.get(x.id);
      if (k?.length) return k.forEach(walk);
      const a = toT(x.start_date) ?? toT(x.end_date), b = toT(x.end_date) ?? toT(x.start_date);
      if (a == null || b == null) return;
      lo = lo == null ? Math.min(a, b) : Math.min(lo, a, b);
      hi = hi == null ? Math.max(a, b) : Math.max(hi, a, b);
    };
    walk(t);
    return lo == null || hi == null ? null : [lo, hi];
  };

  const barGeom = (t: Task) => {
    let s = toT(t.start_date) ?? toT(t.end_date), e = toT(t.end_date) ?? toT(t.start_date);
    if (kidsVis.get(t.id)?.length) { const sp = span(t); if (!sp) return null; return { left: x(sp[0]), width: Math.max(((sp[1] - sp[0]) / DAY + 1) * dw, 8) }; }
    if (s == null || e == null) return null;
    if (drag?.id === t.id) {
      if (drag.mode !== "r") s += drag.dd * DAY;
      if (drag.mode !== "l") e += drag.dd * DAY;
      if (e < s) [s, e] = [e, s];
    }
    return { left: x(s), width: Math.max(((e - s) / DAY + 1) * dw, 8) };
  };

  return (
    <div>
      <div className="tl-tools">
        {seeAll && <>
        <span className="muted">Agrupar por</span>
        <div className="seg">
          <button className={group === "projeto" ? "on" : ""} onClick={() => setGroup("projeto")}>Projeto</button>
          <button className={group === "pessoa" ? "on" : ""} onClick={() => setGroup("pessoa")}>Pessoa</button>
        </div></>}
        <span className="grow" />
        <div className="seg">
          {(["dia", "semana", "mes"] as Zoom[]).map((z) => (
            <button key={z} className={zoom === z ? "on" : ""} onClick={() => setZoom(z)}>{z === "dia" ? "Dias" : z === "semana" ? "Semanas" : "Meses"}</button>
          ))}
        </div>
        <button className="tool tl-nav" onClick={() => scrollBy(-1)} aria-label="Voltar no tempo" title="Voltar no tempo"><ChevronLeft size={16} /></button>
        <button className="tool" onClick={scrollToday}>Hoje</button>
        <button className="tool tl-nav" onClick={() => scrollBy(1)} aria-label="Avançar no tempo" title="Avançar no tempo"><ChevronRight size={16} /></button>
      </div>
      <div className={`tl${panning ? " panning" : ""}`} ref={scroller} onPointerDown={onPanDown} onPointerMove={onPanMove} onPointerUp={onPanUp} onPointerCancel={onPanUp}>
        <div style={{ width: LEFT + W }}>
          <div className="tl-row tl-headrow">
            <div className="tl-left tl-hl">Atividade</div>
            <div className="tl-track" style={{ width: W }}>
              {header.months.map((m, i) => <div key={i} className="tl-month" style={{ left: m.left, width: m.w }}>{m.label}</div>)}
              {header.ticks.map((d, i) => <div key={i} className={`tl-tick${d.we ? " we" : ""}`} style={{ left: d.left, width: d.w }}>{d.label}</div>)}
              <div className="tl-today-h" style={{ left: x(T0) + dw / 2 - 18 }}>Hoje</div>
            </div>
          </div>
          <div className="tl-body">
            <div className="tl-today" style={{ left: LEFT + x(T0) + dw / 2 }} />
            {zoom === "dia" && header.ticks.filter((d) => d.we).map((d, i) => <div key={i} className="tl-we" style={{ left: LEFT + d.left, width: d.w }} />)}
            {groups.map((g) => {
              const isClosed = closed.has(g.k);
              const color = groupBy === "projeto" ? projectById.get(g.k)?.color ?? "#9aa3ae" : null;
              return (
                <div key={g.k || "none"}>
                  <div className="tl-row tl-grp">
                    <button className="tl-left" onClick={() => setClosed((s) => { const n = new Set(s); n.has(g.k) ? n.delete(g.k) : n.add(g.k); return n; })}>
                      {isClosed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      {color ? <span className="dot" style={{ background: color }} /> : <Avatar p={profileById.get(g.k)} size={20} />}
                      <span className="nm">{g.label}</span>
                      <span className="muted">{g.list.length}</span>
                    </button>
                    <div className="tl-track" style={{ width: W }} />
                  </div>
                  {!isClosed && flatten(g.list, kidsVis, folded).map(({ t, depth, kids }) => {
                    const geo = barGeom(t);
                    const due = toT(t.due_date);
                    const c = projectById.get(t.project_id ?? "")?.color ?? "#9aa3ae";
                    return (
                      <div className="tl-row" key={t.id}>
                        <div className="tl-left tl-task" style={{ paddingLeft: 12 + depth * 18 }}>
                          {kids ? (
                            <button className="tl-fold" onClick={() => setFolded((s) => { const n = new Set(s); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} aria-label="Expandir ou recolher">
                              {folded.has(t.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            </button>
                          ) : null}
                          <button className="tl-open" onClick={() => onOpen(t.id)}>
                          {groupBy === "projeto" ? (seeAll ? <Avatar p={t.assignee_id ? profileById.get(t.assignee_id) : null} size={18} /> : <span className="dot" style={{ background: c }} />) : <span className="dot" style={{ background: c }} />}
                          <span className="nm">{t.title || "Sem título"}</span>
                          </button>
                        </div>
                        <div className="tl-track" style={{ width: W }}>
                          {geo && (
                            <div
                              className={`tl-bar${t.status === "done" ? " done" : ""}${drag?.id === t.id ? " dragging" : ""}${kids ? " sum" : ""}`}
                              style={{ left: geo.left + 1, width: geo.width - 2, ["--c" as string]: c }}
                              onPointerDown={(e) => { e.preventDefault(); if (kids) onOpen(t.id); else setDrag({ id: t.id, mode: "move", x0: e.clientX, dd: 0 }); }}
                              title={t.title}
                            >
                              {!kids && <span className="h l" onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setDrag({ id: t.id, mode: "l", x0: e.clientX, dd: 0 }); }} />}
                              <span className="lbl">{t.title}</span>
                              {!kids && <span className="h r" onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setDrag({ id: t.id, mode: "r", x0: e.clientX, dd: 0 }); }} />}
                            </div>
                          )}
                          {!geo && due == null && <span className="tl-nodate">sem datas</span>}
                          {due != null && <div className={`tl-due${t.status !== "done" && due < T0 ? " late" : ""}`} style={{ left: x(due) + dw / 2 - 6 }} title={`Prazo ${t.due_date}`} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {!groups.length && <div className="empty">Nenhuma atividade para mostrar.</div>}
          </div>
        </div>
      </div>
      <p className="tl-hint muted">Arraste a barra para mover as datas, ou as bordas para mudar início e fim. O losango marca o prazo.</p>
    </div>
  );
}
