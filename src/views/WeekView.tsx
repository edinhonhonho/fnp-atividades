import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { assigneesOf, type Task } from "../lib/types";
import { DAY, MONTHS, toISO, toT, todayT } from "../lib/dates";
import { Avatar, displayName } from "../components/ui";
import "./week.css";

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const mondayOf = (t: number) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;

type Item = { key: string; t: Task; s: number; e: number; due: boolean };

export function WeekView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { projectById, profileById, profiles, updateTask, childrenOf } = useWorkspace();
  const T0 = todayT();
  const [w0, setW0] = useState(() => mondayOf(T0));
  const w1 = w0 + 6 * DAY;
  const [drag, setDrag] = useState<{ id: string; x0: number; dd: number; cw: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const ids = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks]);
  const folhas = useMemo(() => tasks.filter((t) => !(childrenOf.get(t.id) ?? []).some((k) => ids.has(k.id))), [tasks, childrenOf, ids]);

  // arrastar para mover a atividade de dia
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => setDrag((d) => d && { ...d, dd: Math.round((e.clientX - d.x0) / d.cw) });
    const up = () => {
      setDrag((d) => {
        if (!d) return null;
        const t = tasks.find((x) => x.id === d.id);
        if (!t) return null;
        if (!d.dd) { onOpen(d.id); return null; }
        const mv = (s: string | null) => (s ? toISO(toT(s)! + d.dd * DAY) : s);
        void updateTask(t.id, { start_date: mv(t.start_date), end_date: mv(t.end_date), due_date: t.start_date || t.end_date ? t.due_date : mv(t.due_date) });
        return null;
      });
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up, { once: true });
    return () => removeEventListener("pointermove", move);
  }, [drag?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { rows, semData } = useMemo(() => {
    const m = new Map<string, Item[]>();
    const sem: Task[] = [];
    for (const t of folhas) {
      const a = toT(t.start_date), b = toT(t.end_date), d = toT(t.due_date);
      const s = a ?? b ?? d, e = b ?? a ?? d;
      if (s == null || e == null) { sem.push(t); continue; }
      const lo = Math.min(s, e), hi = Math.max(s, e);
      const dias: Item[] = [];
      if (hi >= w0 && lo <= w1) dias.push({ key: t.id, t, s: lo, e: hi, due: a == null && b == null });
      if ((a != null || b != null) && d != null && (d < lo || d > hi) && d >= w0 && d <= w1) dias.push({ key: t.id + "d", t, s: d, e: d, due: true });
      if (!dias.length) continue;
      const donos = assigneesOf(t);
      for (const k of donos.length ? donos : [""]) { if (!m.has(k)) m.set(k, []); m.get(k)!.push(...dias); }
    }
    const nome = (k: string) => (k ? displayName(profileById.get(k)) : "Sem responsável");
    const ordem = [...profiles].filter((p) => p.active).map((p) => p.id);
    const rows = [...m.entries()]
      .sort((x, y) => (x[0] ? 0 : 1) - (y[0] ? 0 : 1) || nome(x[0]).localeCompare(nome(y[0]), "pt-BR"))
      .map(([k, list]) => {
        list.sort((p, q) => p.s - q.s || q.e - p.e);
        const fim: number[] = [];
        const placed = list.map((it) => {
          const s = Math.max(it.s, w0), e = Math.min(it.e, w1);
          let lane = fim.findIndex((x) => x < s);
          if (lane < 0) lane = fim.length;
          fim[lane] = e;
          return { it, lane, c0: Math.round((s - w0) / DAY), span: Math.round((e - s) / DAY) + 1 };
        });
        return { k, nome: nome(k), lanes: Math.max(1, fim.length), placed };
      });
    void ordem;
    return { rows, semData: sem };
  }, [folhas, w0, w1, profiles, profileById]); // eslint-disable-line react-hooks/exhaustive-deps

  const d0 = new Date(w0), d1 = new Date(w1);
  const rotulo = d0.getUTCMonth() === d1.getUTCMonth()
    ? `${d0.getUTCDate()}–${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`
    : `${d0.getUTCDate()} ${MONTHS[d0.getUTCMonth()]} – ${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`;
  const hojeNaSemana = T0 >= w0 && T0 <= w1;

  const cols = "168px repeat(5, minmax(0, 1fr)) repeat(2, minmax(0, 0.42fr))";

  return (
    <div className="wk">
      <div className="tl-tools">
        <button className="tool wk-nav" onClick={() => setW0(w0 - 7 * DAY)} aria-label="Semana anterior"><ChevronLeft size={16} /></button>
        <button className="tool wk-nav" onClick={() => setW0(w0 + 7 * DAY)} aria-label="Próxima semana"><ChevronRight size={16} /></button>
        <b className="wk-range">{rotulo}</b>
        <span className="grow" />
        <button className="tool" disabled={hojeNaSemana} onClick={() => setW0(mondayOf(T0))}>Hoje</button>
      </div>

      <div className="wk-grid" ref={gridRef}>
        <div className="wk-head" style={{ gridTemplateColumns: cols }}>
          <div />
          {DOW.map((n, i) => {
            const t = w0 + i * DAY;
            return (
              <div key={n} className={`wk-dh${i > 4 ? " we" : ""}${t === T0 ? " today" : ""}`}>
                <span>{n}</span><b>{new Date(t).getUTCDate()}</b>
              </div>
            );
          })}
        </div>

        {rows.length === 0 && <div className="wk-empty">Nenhuma atividade com data nesta semana.</div>}

        {rows.map((r) => (
          <div key={r.k || "none"} className="wk-row" style={{ gridTemplateColumns: cols, gridAutoRows: 30 }}>
            <div className="wk-who" style={{ gridColumn: 1, gridRow: `1 / span ${r.lanes}` }}>
              {r.k ? <Avatar p={profileById.get(r.k)} size={22} /> : null}
              <span>{r.nome}</span>
            </div>
            {DOW.map((n, i) => (
              <div key={n} className={`wk-cell${i > 4 ? " we" : ""}${w0 + i * DAY === T0 ? " today" : ""}`} style={{ gridColumn: i + 2, gridRow: `1 / span ${r.lanes}` }} />
            ))}
            {r.placed.map(({ it, lane, c0, span }) => {
              const t = it.t;
              const cor = projectById.get(t.project_id ?? "")?.color ?? "#9aa3ae";
              const movendo = drag?.id === t.id ? drag.dd : 0;
              const c = Math.min(Math.max(c0 + movendo, 0), 7 - span);
              return (
                <div
                  key={it.key + r.k}
                  className={`wk-it${it.due ? " due" : ""}${t.status === "done" ? " done" : ""}${movendo ? " dragging" : ""}${it.s < w0 ? " cl" : ""}${it.e > w1 ? " cr" : ""}`}
                  style={{ gridColumn: `${c + 2} / span ${span}`, gridRow: lane + 1, ["--c" as string]: cor }}
                  title={`${t.title}${it.due ? " (prazo)" : ""}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    const cw = (gridRef.current?.querySelector(".wk-cell:not(.we)") as HTMLElement | null)?.getBoundingClientRect().width ?? 120;
                    setDrag({ id: t.id, x0: e.clientX, dd: 0, cw });
                  }}
                >
                  {it.due && <Flag size={11} />}
                  <span className="lbl">{t.title || "Sem título"}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {semData.length > 0 && (
        <div className="wk-sem">
          <span className="muted">Sem data ({semData.length})</span>
          {semData.map((t) => (
            <button key={t.id} onClick={() => onOpen(t.id)} style={{ ["--c" as string]: projectById.get(t.project_id ?? "")?.color ?? "#9aa3ae" }}>{t.title || "Sem título"}</button>
          ))}
        </div>
      )}
    </div>
  );
}
