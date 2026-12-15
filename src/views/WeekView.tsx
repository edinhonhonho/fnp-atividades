import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { assigneesOf, type Task } from "../lib/types";
import { DAY, MONTHS, toISO, toT, todayT } from "../lib/dates";
import { Avatar } from "../components/ui";
import "./week.css";

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const PX = 30; // altura de 1 hora
const CAP = 8; // horas de um dia de trabalho
const mondayOf = (t: number) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;


export function WeekView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { projectById, profileById, updateTask, childrenOf } = useWorkspace();
  const T0 = todayT();
  const [w0, setW0] = useState(() => mondayOf(T0));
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

  const w4 = w0 + 4 * DAY; // só dias úteis (seg–sex)
  /** Cada atividade vira um bloco por dia útil do seu período, com as horas divididas igualmente. */
  const { dias, semData } = useMemo(() => {
    type Bl = { t: Task; h: number; k: number; n: number; prazo?: boolean };
    const dias: Bl[][] = [[], [], [], [], []];
    const sem: Task[] = [];
    const util = (t: number) => { const g = new Date(t).getUTCDay(); return g !== 0 && g !== 6; };
    for (const t of folhas) {
      const a = toT(t.start_date), b = toT(t.end_date), d = toT(t.due_date);
      if (a == null && b == null && d == null) { sem.push(t); continue; }
      const completo = a != null && b != null;
      const lo = completo ? Math.min(a!, b!) : (a ?? b ?? d)!;
      const hi = completo ? Math.max(a!, b!) : lo;
      const lista: number[] = [];
      for (let x = lo; x <= hi && lista.length < 400; x += DAY) if (util(x)) lista.push(x);
      if (!lista.length) { let x = lo; while (!util(x)) x += DAY; lista.push(x); }
      const n = lista.length, h = (t.hours_spent || 0) / n;
      lista.forEach((x, k) => { if (x >= w0 && x <= w4) dias[Math.round((x - w0) / DAY)]!.push({ t, h, k, n }); });
      if (completo && d != null && d >= w0 && d <= w4 && !lista.includes(d)) dias[Math.round((d - w0) / DAY)]!.push({ t, h: 0, k: 0, n: 1, prazo: true });
    }
    const nome = (x: Task) => projectById.get(x.project_id ?? "")?.name ?? "";
    dias.forEach((l) => l.sort((x, y) => Number(!!x.prazo) - Number(!!y.prazo) || nome(x.t).localeCompare(nome(y.t), "pt-BR") || x.t.title.localeCompare(y.t.title, "pt-BR")));
    return { dias, semData: sem };
  }, [folhas, w0, w4, projectById]);

  const d0 = new Date(w0), d1 = new Date(w4);
  const rotulo = d0.getUTCMonth() === d1.getUTCMonth()
    ? `${d0.getUTCDate()}–${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`
    : `${d0.getUTCDate()} ${MONTHS[d0.getUTCMonth()]} – ${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`;
  const hojeNaSemana = T0 >= w0 && T0 <= w4;
  const total = dias.map((l) => l.reduce((a, b) => a + b.h, 0));
  const vazio = dias.every((l) => l.length === 0);
  const H = (n: number) => `${(Math.round(n * 10) / 10).toString().replace(".", ",")} h`;

  return (
    <div className="wk">
      <div className="tl-tools">
        <button className="tool wk-nav" onClick={() => setW0(w0 - 7 * DAY)} aria-label="Semana anterior"><ChevronLeft size={16} /></button>
        <button className="tool wk-nav" onClick={() => setW0(w0 + 7 * DAY)} aria-label="Próxima semana"><ChevronRight size={16} /></button>
        <b className="wk-range">{rotulo}</b>
        <span className="grow" />
        <span className="wk-note">Dia de {CAP} h · horas divididas entre os dias do período</span>
        <button className="tool" disabled={hojeNaSemana} onClick={() => setW0(mondayOf(T0))}>Hoje</button>
      </div>

      <div className="wk-grid wk-days" ref={gridRef}>
        <div className="wk-axis" style={{ height: CAP * PX }}>
          {Array.from({ length: CAP / 2 + 1 }, (_, i) => <span key={i} style={{ top: i * 2 * PX }}>{i * 2} h</span>)}
        </div>
        {dias.map((lista, i) => {
          const t = w0 + i * DAY, tot = total[i]!;
          return (
            <div key={i} className={`wk-day${t === T0 ? " today" : ""}`}>
              <div className="wk-dh">
                <span>{DOW[i]}<em>{tot ? H(tot) : ""}</em></span>
                <b>{new Date(t).getUTCDate()}</b>
                <i className="wk-load"><u style={{ width: `${Math.min(100, (tot / CAP) * 100)}%`, background: tot > CAP ? "#d33f2c" : "#378add" }} /></i>
              </div>
              <div className="wk-stack" style={{ minHeight: CAP * PX }}>
                <i className="wk-cap" style={{ top: CAP * PX }} />
                {lista.map((b, n) => {
                  const tk = b.t;
                  const cor = projectById.get(tk.project_id ?? "")?.color ?? "#9aa3ae";
                  const donos = assigneesOf(tk);
                  const movendo = drag?.id === tk.id;
                  const alt = b.prazo ? 30 : b.h > 0 ? Math.max(b.h * PX, 26) : 34;
                  const down = (e: React.PointerEvent) => {
                    e.preventDefault();
                    const cw = (gridRef.current?.querySelector(".wk-day") as HTMLElement | null)?.getBoundingClientRect().width ?? 150;
                    setDrag({ id: tk.id, x0: e.clientX, dd: 0, cw });
                  };
                  const dica = b.n > 1 ? ` · dia ${b.k + 1} de ${b.n}` : "";
                  return (
                    <div key={tk.id + n} className={`wk-b${tk.status === "done" ? " done" : ""}${movendo ? " dragging" : ""}${b.k > 0 ? " cont" : ""}${b.k < b.n - 1 ? " more" : ""}`}
                      style={{ height: alt, ["--c" as string]: cor, transform: movendo ? `translateX(${drag!.dd * drag!.cw}px)` : undefined }}
                      title={`${tk.title || "Sem título"}${b.prazo ? " · prazo" : b.h ? ` · ${H(b.h)} neste dia${dica}` : " · sem horas informadas"}${tk.hours_spent ? ` (${H(tk.hours_spent)} no total)` : ""}`}
                      onPointerDown={down}>
                      <div className={`wk-bi${b.prazo ? " prazo" : b.h > 0 ? "" : " sem"}`}>
                        {b.prazo ? <Flag size={12} /> : null}
                        <div className="wk-tx">
                          <span className="wk-ev-t">{tk.title || "Sem título"}</span>
                          <span className="wk-ev-d">{b.prazo ? "Prazo" : b.h > 0 ? `${H(b.h)}${dica}` : `sem horas${dica}`}</span>
                        </div>
                        {alt >= 48 && <span className="wk-av">{donos.slice(0, 2).map((id) => <Avatar key={id} p={profileById.get(id)} size={18} />)}</span>}
                      </div>
                    </div>
                  );
                })}
                {tot > CAP && <div className="wk-over">+{H(tot - CAP)} acima do dia</div>}
              </div>
            </div>
          );
        })}
        {vazio && <div className="wk-empty wk-empty-abs">Nenhuma atividade com data nesta semana.</div>}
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
