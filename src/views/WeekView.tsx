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
  const { itens, lanes, semData } = useMemo(() => {
    type It = { t: Task; s: number; e: number; marco: boolean; rot: string; ini: number; fim: number; prazoEm?: number };
    const list: It[] = [];
    const sem: Task[] = [];
    for (const t of folhas) {
      const a = toT(t.start_date), b = toT(t.end_date), d = toT(t.due_date);
      if (a == null && b == null && d == null) { sem.push(t); continue; }
      if (a != null && b != null) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        const barra = hi >= w0 && lo <= w4;
        // prazo depois do fim: a barra continua tracejada até a bandeira do prazo
        const prazoEm = barra && d != null && d > hi && d <= w4 ? d : undefined;
        if (barra) list.push({ t, s: Math.max(lo, w0), e: Math.min(hi, w4), marco: false, rot: "", ini: lo, fim: hi, prazoEm });
        if (d != null && d < lo && d >= w0 && d <= w4) list.push({ t, s: d, e: d, marco: true, rot: "Prazo", ini: d, fim: d });
        continue;
      }
      // sem início e fim completos: só marcos
      if (a != null && a >= w0 && a <= w4) list.push({ t, s: a, e: a, marco: true, rot: "Início", ini: a, fim: a });
      if (b != null && b >= w0 && b <= w4) list.push({ t, s: b, e: b, marco: true, rot: "Fim", ini: b, fim: b });
      if (d != null && d >= w0 && d <= w4 && d !== a && d !== b) list.push({ t, s: d, e: d, marco: true, rot: "Prazo", ini: d, fim: d });
    }
    const nome = (t: Task) => displayName(profileById.get(assigneesOf(t)[0] ?? ""));
    list.sort((x, y) => x.s - y.s || y.e - x.e || nome(x.t).localeCompare(nome(y.t), "pt-BR"));
    const fim: number[] = [];
    const itens = list.map((it) => {
      const ate = Math.max(it.e, it.prazoEm ?? 0);
      let lane = fim.findIndex((v) => v < it.s);
      if (lane < 0) lane = fim.length;
      fim[lane] = ate;
      return { ...it, lane, c0: Math.round((it.s - w0) / DAY), span: Math.round((ate - it.s) / DAY) + 1, barSpan: Math.round((it.e - it.s) / DAY) + 1 };
    });
    return { itens, lanes: Math.max(fim.length, 1), semData: sem };
  }, [folhas, w0, w4, profileById]);

  const d0 = new Date(w0), d1 = new Date(w4);
  const rotulo = d0.getUTCMonth() === d1.getUTCMonth()
    ? `${d0.getUTCDate()}–${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`
    : `${d0.getUTCDate()} ${MONTHS[d0.getUTCMonth()]} – ${d1.getUTCDate()} ${MONTHS[d1.getUTCMonth()]} ${d1.getUTCFullYear()}`;
  const hojeNaSemana = T0 >= w0 && T0 <= w4;
  const dm = (t: number) => `${new Date(t).getUTCDate()} ${MONTHS[new Date(t).getUTCMonth()]}`;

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
        <div className="wk-bg">
          {DOW.slice(0, 5).map((n, i) => {
            const t = w0 + i * DAY;
            return (
              <div key={n} className={`wk-col${t === T0 ? " today" : ""}`}>
                <div className="wk-dh"><span>{n}</span><b>{new Date(t).getUTCDate()}</b></div>
              </div>
            );
          })}
        </div>
        <div className="wk-body" style={{ gridAutoRows: 46, minHeight: Math.max(lanes, 8) * 46 + 12 }}>
          {itens.map((it, n) => {
            const t = it.t;
            const cor = projectById.get(t.project_id ?? "")?.color ?? "#9aa3ae";
            const donos = assigneesOf(t);
            const movendo = drag?.id === t.id;
            const esq = !it.marco && it.ini < w0, dir = !it.marco && it.fim > w4;
            const down = (e: React.PointerEvent) => {
              e.preventDefault();
              const cw = (gridRef.current?.querySelector(".wk-col") as HTMLElement | null)?.getBoundingClientRect().width ?? 150;
              setDrag({ id: t.id, x0: e.clientX, dd: 0, cw });
            };
            const comPrazo = it.prazoEm != null;
            const titulo = it.marco ? `${t.title} · ${it.rot.toLowerCase()} ${dm(it.s)}` : `${t.title} · ${dm(it.ini)} → ${dm(it.fim)}${comPrazo ? ` · prazo ${dm(it.prazoEm!)}` : ""}`;
            return (
              <div
                key={t.id + n}
                className={`wk-ev${it.marco ? " marco" : ""}${comPrazo ? " cp" : ""}${t.status === "done" ? " done" : ""}${movendo ? " dragging" : ""}${esq ? " cl" : ""}${dir ? " cr" : ""}`}
                style={{ gridColumn: `${it.c0 + 1} / span ${it.span}`, gridRow: it.lane + 1, ["--c" as string]: cor, ["--n" as string]: it.span, transform: movendo ? `translateX(${drag!.dd * drag!.cw}px)` : undefined }}
                title={titulo}
                onPointerDown={down}
              >
                {comPrazo ? (
                  <>
                    <div className="wk-bar" style={{ gridColumn: `1 / span ${it.barSpan}` }}>
                      <div className="wk-tx">
                        <span className="wk-ev-t">{t.title || "Sem título"}</span>
                        <span className="wk-ev-d">{`${esq ? "◂ " : ""}${dm(it.ini)} → ${dm(it.fim)}`}</span>
                      </div>
                      <span className="wk-av">{donos.slice(0, 3).map((id) => <Avatar key={id} p={profileById.get(id)} size={20} />)}</span>
                    </div>
                    <div className="wk-due" style={{ gridColumn: `${it.barSpan + 1} / -1` }}>
                      <span className="wk-line" />
                      <span className="wk-flag"><Flag size={12} /> Prazo · {dm(it.prazoEm!)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    {it.marco ? <Flag size={13} className="wk-fl" /> : null}
                    <div className="wk-tx">
                      <span className="wk-ev-t">{it.marco ? `Prazo: ${t.title || "Sem título"}` : t.title || "Sem título"}</span>
                      <span className="wk-ev-d">{it.marco ? `${it.rot} · ${dm(it.s)}` : `${esq ? "◂ " : ""}${dm(it.ini)} → ${dm(it.fim)}${dir ? " ▸" : ""}`}</span>
                    </div>
                    <span className="wk-av">{donos.slice(0, 3).map((id) => <Avatar key={id} p={profileById.get(id)} size={20} />)}</span>
                  </>
                )}
              </div>
            );
          })}
          {itens.length === 0 && <div className="wk-empty">Nenhuma atividade com data nesta semana.</div>}
        </div>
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
