import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { assigneesOf, type Task } from "../lib/types";
import { DAY, MONTHS, toISO, toT, todayT } from "../lib/dates";
import { Avatar, displayName } from "../components/ui";
import "./week.css";

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const mondayOf = (t: number) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;


export function WeekView({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  const { projectById, profileById, updateTask, childrenOf } = useWorkspace();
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

  const { dias, semData } = useMemo(() => {
    const dias: { t: Task; ini: boolean; fim: boolean; prazo: boolean }[][] = Array.from({ length: 7 }, () => []);
    const sem: Task[] = [];
    for (const t of folhas) {
      const a = toT(t.start_date), b = toT(t.end_date), d = toT(t.due_date);
      const s = a ?? b ?? d, e = b ?? a ?? d;
      if (s == null || e == null) { sem.push(t); continue; }
      const lo = Math.min(s, e), hi = Math.max(s, e);
      for (let i = 0; i < 7; i++) {
        const dia = w0 + i * DAY;
        const noIntervalo = dia >= lo && dia <= hi;
        const prazo = d === dia;
        const ini = dia === lo || !noIntervalo, fim = dia === hi || !noIntervalo;
        if ((noIntervalo || prazo) && (i < 5 || ini || fim || prazo)) dias[i]!.push({ t, ini, fim, prazo });
      }
    }
    const nome = (t: Task) => displayName(profileById.get(assigneesOf(t)[0] ?? ""));
    for (const l of dias) l.sort((x, y) => nome(x.t).localeCompare(nome(y.t), "pt-BR") || x.t.title.localeCompare(y.t.title, "pt-BR"));
    return { dias, semData: sem };
  }, [folhas, w0, profileById]);

  const d0 = new Date(w0), d1 = new Date(w1);
  const rotulo = d0.getUTCMonth() === d1.getUTCMonth()
    ? `${d0.getUTCDate()}–${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`
    : `${d0.getUTCDate()} ${MONTHS[d0.getUTCMonth()]} – ${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`;
  const hojeNaSemana = T0 >= w0 && T0 <= w1;

  const cols = "repeat(5, minmax(0, 1fr)) repeat(2, minmax(0, 0.55fr))";

  return (
    <div className="wk">
      <div className="tl-tools">
        <button className="tool wk-nav" onClick={() => setW0(w0 - 7 * DAY)} aria-label="Semana anterior"><ChevronLeft size={16} /></button>
        <button className="tool wk-nav" onClick={() => setW0(w0 + 7 * DAY)} aria-label="Próxima semana"><ChevronRight size={16} /></button>
        <b className="wk-range">{rotulo}</b>
        <span className="grow" />
        <button className="tool" disabled={hojeNaSemana} onClick={() => setW0(mondayOf(T0))}>Hoje</button>
      </div>

      <div className="wk-grid" ref={gridRef} style={{ gridTemplateColumns: cols }}>
        {DOW.map((n, i) => {
          const t = w0 + i * DAY;
          return (
            <div key={n} className={`wk-col${i > 4 ? " we" : ""}${t === T0 ? " today" : ""}`}>
              <div className="wk-dh"><span>{n}</span><b>{new Date(t).getUTCDate()}</b></div>
              <div className="wk-day">
                {dias[i]!.map(({ t: k, ini, fim, prazo }) => {
                  const cor = projectById.get(k.project_id ?? "")?.color ?? "#9aa3ae";
                  const donos = assigneesOf(k);
                  const movendo = drag?.id === k.id;
                  return (
                    <div
                      key={k.id}
                      className={`wk-ev${k.status === "done" ? " done" : ""}${movendo ? " dragging" : ""}${ini || prazo ? "" : " cl"}${fim ? "" : " cr"}`}
                      style={{ ["--c" as string]: cor, transform: movendo ? `translateX(${drag!.dd * drag!.cw}px)` : undefined }}
                      title={k.title}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        const cw = (gridRef.current?.querySelector(".wk-col:not(.we)") as HTMLElement | null)?.getBoundingClientRect().width ?? 120;
                        setDrag({ id: k.id, x0: e.clientX, dd: 0, cw });
                      }}
                    >
                      <span className="wk-ev-t">{k.title || "Sem título"}</span>
                      {(ini || prazo) && (
                        <span className="wk-ev-m">
                          <span className="wk-av">{donos.slice(0, 3).map((id) => <Avatar key={id} p={profileById.get(id)} size={16} />)}</span>
                          {prazo && <span className="wk-tag due"><Flag size={10} /> prazo</span>}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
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
