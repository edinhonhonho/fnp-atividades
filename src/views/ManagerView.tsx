import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useWorkspace } from "../lib/store";
import type { Task } from "../lib/types";
import { DAY, businessDays, fmtFull, fmtHours, toISO, toT, todayT } from "../lib/dates";
import { Avatar, displayName } from "../components/ui";
import "./manager.css";

type Period = "mes" | "trimestre" | "ano" | "custom";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Período de referência: o mês/trimestre/ano atual, deslocado por "off" unidades (-1 = o anterior). */
function range(p: Period, off: number, from: string, to: string): [number, number] {
  const n = new Date(todayT()), Y = n.getUTCFullYear(), M = n.getUTCMonth();
  switch (p) {
    case "mes": return [Date.UTC(Y, M + off, 1), Date.UTC(Y, M + off + 1, 0)];
    case "trimestre": { const q = Math.floor(M / 3) * 3 + off * 3; return [Date.UTC(Y, q, 1), Date.UTC(Y, q + 3, 0)]; }
    case "ano": return [Date.UTC(Y + off, 0, 1), Date.UTC(Y + off, 11, 31)];
    default: {
      const a = toT(from) ?? Date.UTC(Y, M, 1), b = toT(to) ?? Date.UTC(Y, M + 1, 0);
      return [Math.min(a, b), Math.max(a, b)];
    }
  }
}

const rotuloPeriodo = (p: Period, a: number) => {
  const d = new Date(a), y = d.getUTCFullYear();
  if (p === "mes") return `${MESES[d.getUTCMonth()]![0]!.toUpperCase()}${MESES[d.getUTCMonth()]!.slice(1)} de ${y}`;
  if (p === "trimestre") return `${Math.floor(d.getUTCMonth() / 3) + 1}º trimestre de ${y}`;
  if (p === "ano") return String(y);
  return "Período personalizado";
};

/** Horas da atividade que caem no período, rateadas pelos dias úteis entre início e fim. */
function hoursIn(t: Task, a: number, b: number) {
  const h = +t.hours_spent || 0;
  if (!h) return 0;
  let s = toT(t.start_date) ?? toT(t.end_date), e = toT(t.end_date) ?? toT(t.start_date);
  if (s == null || e == null) {
    const c = new Date(t.created_at);
    const d = Date.UTC(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate());
    return d >= a && d <= b ? h : 0;
  }
  if (e < s) [s, e] = [e, s];
  const tot = businessDays(s, e) || 1, o0 = Math.max(s, a), o1 = Math.min(e, b);
  if (o1 < o0) return 0;
  return (h * (businessDays(o0, o1) || (tot === 1 && o0 === o1 ? 1 : 0))) / tot;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function ManagerView({ tasks }: { tasks: Task[] }) {
  const { profiles, projects, projectById, profileById, childrenOf } = useWorkspace();
  const idsProj = useMemo(() => new Set(projects.map((p) => p.id)), [projects]);
  const [period, setPeriod] = useState<Period>("mes");
  const [off, setOff] = useState(0);
  const [from, setFrom] = useState(toISO(todayT() - 30 * DAY));
  const [to, setTo] = useState(toISO(todayT()));
  const [tip, setTip] = useState<{ x: number; y: number; html: [string, string] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const [a, b] = range(period, off, from, to);

  const data = useMemo(() => {
    const per = new Map<string, Map<string, number>>();
    for (const t of tasks) {
      if (!t.assignee_ids.length || childrenOf.get(t.id)?.length) continue; // mães só somam as filhas: contam as folhas
      const h = hoursIn(t, a, b) / t.assignee_ids.length; // com vários responsáveis, as horas são divididas igualmente
      if (!h) continue;
      for (const pid of t.assignee_ids) {
        if (!per.has(pid)) per.set(pid, new Map());
        const m = per.get(pid)!;
        const k = t.project_id ?? "";
        m.set(k, (m.get(k) ?? 0) + h);
      }
    }
    // alocação planejada (só projetos desta gerência)
    const plano = new Map<string, Map<string, number>>();
    for (const p of profiles) {
      if (!p.active) continue;
      const m = new Map(Object.entries(p.allocation ?? {}).filter(([k, v]) => v > 0 && idsProj.has(k)));
      if (m.size) { plano.set(p.id, m); if (!per.has(p.id)) per.set(p.id, new Map()); }
    }
    // inclui quem está na equipe mesmo sem horas
    for (const p of profiles) if (!per.has(p.id) && tasks.some((t) => t.assignee_ids.includes(p.id))) per.set(p.id, new Map());
    const order = (id: string) => { const i = projects.findIndex((p) => p.id === id); return i < 0 ? 999 : i; };
    const projIds = [...new Set([...per.values(), ...plano.values()].flatMap((m) => [...m.keys()]))].sort((x, y) => order(x) - order(y));
    const people = [...per.keys()].sort((x, y) => displayName(profileById.get(x)).localeCompare(displayName(profileById.get(y))));
    const stacks = people.map((p) => {
      const m = per.get(p)!;
      const h = [...m.values()].reduce((s, v) => s + v, 0);
      const base = h;
      const segs = projIds.filter((id) => m.get(id)).map((id) => ({
        id, h: m.get(id)!, pct: base ? m.get(id)! / base : 0,
        color: projectById.get(id)?.color ?? "#9aa3ae", name: projectById.get(id)?.name ?? "Sem projeto",
      }));
      const pm = plano.get(p) ?? new Map<string, number>();
      const ptot = [...pm.values()].reduce((s, v) => s + v, 0);
      const psegs = projIds.filter((id) => pm.get(id)).map((id) => ({
        id, h: 0, pct: pm.get(id)! / ptot, raw: pm.get(id)!,
        color: projectById.get(id)?.color ?? "#9aa3ae", name: projectById.get(id)?.name ?? "Sem projeto",
      }));
      return { p, h, base, segs, m, psegs, pm, ptot };
    });
    return { projIds, stacks };
  }, [tasks, a, b, profiles, projects, projectById, profileById, childrenOf, idsProj]);

  const totH = data.stacks.reduce((s, x) => s + x.h, 0);

  // geometria do gráfico
  const H = 440, padL = 44, padB = 66, padT = 20, plotH = H - padT - padB;
  const n = Math.max(data.stacks.length, 1);
  const slot = (w - padL - 8) / n, bw = Math.min(slot * 0.34, 84), // uma barra por pessoa (realizado); o plano vira uma linha de 100% ao lado
    lw = slot - bw - 14 >= 96 ? Math.min(slot - bw - 22, 104) : 30, tot = bw + 14 + lw;

  return (
    <div className="mgr">
      <div className="mgr-tools">
        <div className="seg">
          {([["mes", "Mês"], ["trimestre", "Trimestre"], ["ano", "Ano"], ["custom", "Personalizado"]] as [Period, string][]).map(([k, l]) => (
            <button key={k} className={period === k ? "on" : ""} onClick={() => { setPeriod(k); setOff(0); }}>{l}</button>
          ))}
        </div>
        {period === "custom" ? (
          <div className="mgr-dates">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
            <span className="muted">até</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
          </div>
        ) : (
          <div className="mgr-step">
            <button className="tool" onClick={() => setOff(off - 1)} aria-label="Período anterior"><ChevronLeft size={16} /></button>
            <b>{rotuloPeriodo(period, a)}</b>
            <button className="tool" onClick={() => setOff(off + 1)} aria-label="Próximo período"><ChevronRight size={16} /></button>
            {off !== 0 && <button className="tool mgr-now" onClick={() => setOff(0)}>Atual</button>}
          </div>
        )}
        <span className="grow" />
        <span className="muted mgr-sum">{fmtFull(toISO(a))} a {fmtFull(toISO(b))} · <b>{fmtHours(totH)}</b> registradas</span>
      </div>

      <section className="mgr-card">
        <h3>Como cada pessoa divide o tempo entre os projetos</h3>
        <p className="muted">A barra mostra o que as horas registradas no período indicam. A linha ao lado é o plano: 100% da dedicação, dividida pela alocação definida em Configurações → Membros, com marcações nos limites de cada projeto.</p>
        <div ref={box} className="chart-box" onMouseLeave={() => setTip(null)}>
          <svg width={w} height={H} fontFamily="Inter, system-ui, sans-serif" role="img" aria-label="Barras empilhadas de dedicação por pessoa">
            {[0, 25, 50, 75, 100].map((v) => {
              const y = padT + plotH * (1 - v / 100);
              return (
                <g key={v}>
                  <line x1={padL} x2={w - 4} y1={y} y2={y} stroke="#e9ebee" strokeDasharray={v ? "3 4" : undefined} />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#8a94a1">{v}%</text>
                </g>
              );
            })}
            {!data.stacks.length && <text x={w / 2} y={H / 2} textAnchor="middle" fill="#8a94a1" fontSize={14}>Sem horas registradas neste período.</text>}
            {data.stacks.map((st, i) => {
              const x = padL + slot * i + (slot - tot) / 2;
              const p = profileById.get(st.p);
              const [first, ...rest] = displayName(p).split(" ");
              const cx = x + bw / 2;
              let yb = padT + plotH;
              // linha do plano: 0–100% ao lado da barra, com marcações nos limites de cada projeto
              let acc = 0;
              const faixas = st.psegs.map((sg) => { const ini = acc; acc += sg.pct; return { ...sg, y0: padT + plotH * (1 - ini), y1: padT + plotH * (1 - acc) }; });
              const lx = x + bw + 14;
              const folga = lw > 40;
              return (
                <g key={st.p}>
                  {!st.base && <rect x={x} y={padT} width={bw} height={plotH} rx={4} fill="#f3f4f6" />}
                  {st.segs.map((s, j) => {
                    const h = s.pct * plotH, y0 = yb - h;
                    yb = y0;
                    const last = j === st.segs.length - 1;
                    const fg = s.color === "#e0a213" ? "#1f2933" : "#fff";
                    return (
                      <g key={s.id}
                        onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, html: [s.name, `${displayName(p)} · realizado ${pct(s.pct)} · ${fmtHours(s.h)}${st.pm.get(s.id) ? ` · planejado ${pct(st.pm.get(s.id)! / st.ptot)}` : ""}`] })}>
                        <rect x={x} y={y0 + (last ? 0 : 2)} width={bw} height={Math.max(h - (last ? 0 : 2), 0)} rx={j === 0 || last ? 4 : 0} fill={s.color} />
                        {h >= 40 && bw >= 56 ? (
                          <>
                            <text x={cx} y={y0 + h / 2 - 1} textAnchor="middle" fontFamily="Nunito, Inter, system-ui, sans-serif" fontWeight={800} fontSize={bw > 90 ? 20 : 16} fill={fg} pointerEvents="none">{pct(s.pct)}</text>
                            <text x={cx} y={y0 + h / 2 + 16} textAnchor="middle" fontSize={12} fill={fg} pointerEvents="none">{s.name.length > (bw > 78 ? 11 : 9) ? s.name.slice(0, bw > 78 ? 10 : 8) + "…" : s.name}</text>
                          </>
                        ) : h >= 16 && bw >= 36 ? (
                          <text x={cx} y={y0 + h / 2 + 4} textAnchor="middle" fontWeight={700} fontSize={11} fill={fg} pointerEvents="none">{pct(s.pct)}</text>
                        ) : null}
                      </g>
                    );
                  })}
                  {faixas.length > 0 && (
                    <g>
                      {faixas.slice(1).map((f) => <line key={`g${f.id}`} x1={x} x2={lx} y1={f.y0} y2={f.y0} stroke="#1f2933" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="2 3" />)}
                      {faixas.map((f) => (
                        <g key={f.id} onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, html: [`Planejado · ${f.name}`, `${displayName(p)} · ${f.raw}% da dedicação${st.ptot !== 100 ? ` (${pct(f.pct)} do total planejado)` : ""}`] })}>
                          <line x1={lx} x2={lx} y1={f.y0 - 1} y2={f.y1 + 1} stroke={f.color} strokeWidth={5} strokeLinecap="butt" />
                          <rect x={lx - 5} y={f.y1} width={lw + 10} height={Math.max(f.y0 - f.y1, 1)} fill="transparent" />
                          {f.y0 - f.y1 >= 13 && <text x={lx + 9} y={(f.y0 + f.y1) / 2 + 4} fontSize={11} fontWeight={600} fill="#1f2933">{folga ? `${f.raw}% ${f.name.length > 11 ? f.name.slice(0, 10) + "…" : f.name}` : `${f.raw}%`}</text>}
                        </g>
                      ))}
                      {[0, ...faixas.map((f) => f.y1)].map((y, k) => <line key={`t${k}`} x1={lx - 6} x2={lx + 6} y1={y} y2={y} stroke="#1f2933" strokeWidth={2} />)}
                      <text x={lx} y={padT - 8} textAnchor="middle" fontSize={10} fill="#8a94a1">plano</text>
                    </g>
                  )}
                  <text x={cx} y={padT + plotH + 22} textAnchor="middle" fontFamily="Nunito, Inter, system-ui, sans-serif" fontWeight={800} fontSize={14} fill="#1f2933">{first}</text>
                  {rest.length > 0 && <text x={cx} y={padT + plotH + 38} textAnchor="middle" fontSize={11.5} fill="#8a94a1">{rest.join(" ")}</text>}
                  {!st.psegs.length && <text x={cx} y={padT + plotH + (rest.length ? 54 : 38)} textAnchor="middle" fontSize={11} fill="#b0b7c1">sem plano</text>}
                </g>
              );
            })}
            <line x1={padL} x2={w - 4} y1={padT + plotH} y2={padT + plotH} stroke="#c4cbd4" />
          </svg>
        </div>
        <div className="legend">
          {data.projIds.map((id) => (
            <span key={id}><i style={{ background: projectById.get(id)?.color ?? "#9aa3ae" }} />{projectById.get(id)?.name ?? "Sem projeto"}</span>
          ))}
          <span className="muted">Barra = realizado · linha ao lado = plano (100%)</span>
        </div>
      </section>

      <section className="mgr-card">
        <h3>Horas por pessoa e projeto</h3>
        <div className="tbl-scroll">
          <table className="mt">
            <thead>
              <tr>
                <th>Pessoa</th>
                {data.projIds.map((id) => <th key={id} className="r"><span className="hd"><i style={{ background: projectById.get(id)?.color ?? "#9aa3ae" }} />{projectById.get(id)?.name ?? "Sem projeto"}</span></th>)}
                <th className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.stacks.map((st) => (
                <tr key={st.p}>
                  <td><span className="person"><Avatar p={profileById.get(st.p)} />{displayName(profileById.get(st.p))}</span></td>
                  {data.projIds.map((id) => {
                    const h = st.m.get(id) ?? 0;
                    return <td key={id} className="r">{h ? <>{fmtHours(h)} <span className="muted">{st.base ? pct(h / st.base) : ""}</span></> : <span className="muted">–</span>}{st.pm.get(id) ? <small className="plan">plan. {pct(st.pm.get(id)! / st.ptot)}</small> : null}</td>;
                  })}
                  <td className="r"><b>{fmtHours(st.h)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted note">
          As horas de cada atividade são distribuídas pelos dias úteis entre início e fim, e só a parte que cai no período entra na conta. Atividades sem datas contam na data de criação.
        </p>
      </section>

      {tip && (
        <div className="ctip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
          <b>{tip.html[0]}</b>
          {tip.html[1]}
        </div>
      )}
    </div>
  );
}
