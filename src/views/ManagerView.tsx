import { useEffect, useMemo, useRef, useState } from "react";
import { useWorkspace } from "../lib/store";
import { UNALLOCATED, type Task } from "../lib/types";
import { DAY, businessDays, fmtFull, fmtHours, isLate, toISO, toT, todayT } from "../lib/dates";
import { Avatar, displayName } from "../components/ui";
import "./manager.css";

type Period = "mes" | "mes-passado" | "trimestre" | "ano" | "custom";
type Basis = "horas" | "capacidade";

function range(p: Period, from: string, to: string): [number, number] {
  const n = new Date(todayT()), Y = n.getUTCFullYear(), M = n.getUTCMonth();
  switch (p) {
    case "mes": return [Date.UTC(Y, M, 1), Date.UTC(Y, M + 1, 0)];
    case "mes-passado": return [Date.UTC(Y, M - 1, 1), Date.UTC(Y, M, 0)];
    case "trimestre": { const q = Math.floor(M / 3) * 3; return [Date.UTC(Y, q, 1), Date.UTC(Y, q + 3, 0)]; }
    case "ano": return [Date.UTC(Y, 0, 1), Date.UTC(Y, 11, 31)];
    default: {
      const a = toT(from) ?? Date.UTC(Y, M, 1), b = toT(to) ?? Date.UTC(Y, M + 1, 0);
      return [Math.min(a, b), Math.max(a, b)];
    }
  }
}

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
  const { profiles, projects, projectById, profileById, updateProfile, me, childrenOf } = useWorkspace();
  const [period, setPeriod] = useState<Period>("mes");
  const [from, setFrom] = useState(toISO(todayT() - 30 * DAY));
  const [to, setTo] = useState(toISO(todayT()));
  const [basis, setBasis] = useState<Basis>("horas");
  const [tip, setTip] = useState<{ x: number; y: number; html: [string, string] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const [a, b] = range(period, from, to);
  const weeks = businessDays(a, b) / 5;
  const canEditCap = me?.role === "gerente" || me?.role === "admin";

  const data = useMemo(() => {
    const per = new Map<string, Map<string, number>>();
    for (const t of tasks) {
      if (!t.assignee_id || childrenOf.get(t.id)?.length) continue; // mães só somam as filhas: contam as folhas
      
      const h = hoursIn(t, a, b);
      if (!h) continue;
      if (!per.has(t.assignee_id)) per.set(t.assignee_id, new Map());
      const m = per.get(t.assignee_id)!;
      const k = t.project_id ?? "";
      m.set(k, (m.get(k) ?? 0) + h);
    }
    // inclui quem está na equipe mesmo sem horas
    for (const p of profiles) if (!per.has(p.id) && tasks.some((t) => t.assignee_id === p.id)) per.set(p.id, new Map());
    const order = (id: string) => { const i = projects.findIndex((p) => p.id === id); return i < 0 ? 999 : i; };
    const projIds = [...new Set([...per.values()].flatMap((m) => [...m.keys()]))].sort((x, y) => order(x) - order(y));
    const people = [...per.keys()].sort((x, y) => displayName(profileById.get(x)).localeCompare(displayName(profileById.get(y))));
    const stacks = people.map((p) => {
      const m = per.get(p)!;
      const h = [...m.values()].reduce((s, v) => s + v, 0);
      const cap = (profileById.get(p)?.capacity_hours ?? 40) * weeks;
      const base = basis === "horas" ? h : Math.max(cap, h);
      const segs = projIds.filter((id) => m.get(id)).map((id) => ({
        id, h: m.get(id)!, pct: base ? m.get(id)! / base : 0,
        color: projectById.get(id)?.color ?? "#9aa3ae", name: projectById.get(id)?.name ?? "Sem projeto",
      }));
      if (basis === "capacidade" && base > h) segs.push({ id: "__un", h: base - h, pct: (base - h) / base, color: UNALLOCATED, name: "Não alocado" });
      return { p, h, cap, base, segs, m };
    });
    return { projIds, stacks };
  }, [tasks, a, b, basis, weeks, profiles, projects, projectById, profileById, childrenOf]);

  const totH = data.stacks.reduce((s, x) => s + x.h, 0);
  const totCap = data.stacks.reduce((s, x) => s + x.cap, 0);
  const topProj = data.projIds.map((id) => [id, data.stacks.reduce((s, x) => s + (x.m.get(id) ?? 0), 0)] as const).sort((x, y) => y[1] - x[1])[0];
  const late = tasks.filter((t) => isLate(t.due_date, t.status)).length;

  // geometria do gráfico
  const H = 420, padL = 44, padB = 52, padT = 8, plotH = H - padT - padB;
  const n = Math.max(data.stacks.length, 1);
  const slot = (w - padL - 8) / n, bw = Math.min(slot * 0.7, 132);

  return (
    <div className="mgr">
      <div className="mgr-tools">
        <span className="muted">Período</span>
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
          <option value="mes">Este mês</option>
          <option value="mes-passado">Mês passado</option>
          <option value="trimestre">Este trimestre</option>
          <option value="ano">Este ano</option>
          <option value="custom">Personalizado</option>
        </select>
        {period === "custom" && (
          <>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="muted">até</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <span className="grow" />
        <span className="muted">Percentual sobre</span>
        <div className="seg">
          <button className={basis === "horas" ? "on" : ""} onClick={() => setBasis("horas")}>Horas registradas</button>
          <button className={basis === "capacidade" ? "on" : ""} onClick={() => setBasis("capacidade")}>Capacidade</button>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span>Horas registradas</span><b>{fmtHours(totH)}</b><small>{data.stacks.length} pessoas · {fmtFull(toISO(a))} a {fmtFull(toISO(b))}</small></div>
        <div className="kpi"><span>Ocupação da equipe</span><b>{totCap ? pct(totH / totCap) : "–"}</b><small>de {fmtHours(totCap)} de capacidade</small></div>
        <div className="kpi"><span>Projeto com mais horas</span><b className="ell">{topProj ? projectById.get(topProj[0])?.name ?? "Sem projeto" : "–"}</b><small>{topProj ? `${fmtHours(topProj[1])} · ${totH ? pct(topProj[1] / totH) : "0%"} do total` : ""}</small></div>
        <div className="kpi"><span>Atividades atrasadas</span><b className={late ? "late" : ""}>{late}</b><small>abertas com prazo vencido</small></div>
      </div>

      <section className="mgr-card">
        <h3>Percentual médio de dedicação por projeto ou frente de atuação</h3>
        <p className="muted">{basis === "horas" ? "Divisão das horas registradas por cada pessoa no período." : `Sobre a capacidade semanal de cada pessoa (${weeks.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} semanas úteis). O restante aparece como “Não alocado”.`}</p>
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
              const x = padL + slot * i + (slot - bw) / 2;
              let yb = padT + plotH;
              const p = profileById.get(st.p);
              const [first, ...rest] = displayName(p).split(" ");
              return (
                <g key={st.p}>
                  {!st.base && <rect x={x} y={padT} width={bw} height={plotH} rx={4} fill="#f3f4f6" />}
                  {st.segs.map((s, j) => {
                    const h = s.pct * plotH, y0 = yb - h;
                    yb = y0;
                    const last = j === st.segs.length - 1;
                    const dark = s.id === "__un" || s.color === "#e0a213";
                    const fg = dark ? "#1f2933" : "#fff";
                    return (
                      <g key={s.id}
                        onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, html: [s.name, `${displayName(p)} · ${pct(s.pct)} · ${fmtHours(s.h)}`] })}>
                        <rect x={x} y={y0 + (last ? 0 : 2)} width={bw} height={Math.max(h - (last ? 0 : 2), 0)} rx={j === 0 || last ? 4 : 0} fill={s.color} />
                        {h >= 40 && bw >= 56 ? (
                          <>
                            <text x={x + bw / 2} y={y0 + h / 2 - 1} textAnchor="middle" fontFamily="Nunito, Inter, system-ui, sans-serif" fontWeight={800} fontSize={bw > 90 ? 20 : 16} fill={fg} pointerEvents="none">{pct(s.pct)}</text>
                            <text x={x + bw / 2} y={y0 + h / 2 + 16} textAnchor="middle" fontSize={12} fill={fg} pointerEvents="none">{s.name.length > 16 ? s.name.slice(0, 15) + "…" : s.name}</text>
                          </>
                        ) : h >= 16 && bw >= 36 ? (
                          <text x={x + bw / 2} y={y0 + h / 2 + 4} textAnchor="middle" fontWeight={700} fontSize={11} fill={fg} pointerEvents="none">{pct(s.pct)}</text>
                        ) : null}
                      </g>
                    );
                  })}
                  <text x={x + bw / 2} y={padT + plotH + 22} textAnchor="middle" fontFamily="Nunito, Inter, system-ui, sans-serif" fontWeight={800} fontSize={14} fill="#1f2933">{first}</text>
                  {rest.length > 0 && <text x={x + bw / 2} y={padT + plotH + 38} textAnchor="middle" fontSize={11.5} fill="#8a94a1">{rest.join(" ")}</text>}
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
          {basis === "capacidade" && <span><i style={{ background: UNALLOCATED }} />Não alocado</span>}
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
                <th className="r">Capacidade (h/sem)</th>
              </tr>
            </thead>
            <tbody>
              {data.stacks.map((st) => (
                <tr key={st.p}>
                  <td><span className="person"><Avatar p={profileById.get(st.p)} />{displayName(profileById.get(st.p))}</span></td>
                  {data.projIds.map((id) => {
                    const h = st.m.get(id) ?? 0;
                    return <td key={id} className="r">{h ? <>{fmtHours(h)} <span className="muted">{st.base ? pct(h / st.base) : ""}</span></> : <span className="muted">–</span>}</td>;
                  })}
                  <td className="r"><b>{fmtHours(st.h)}</b></td>
                  <td className="r">
                    {canEditCap ? (
                      <input className="cap" type="number" min={0} max={80} defaultValue={profileById.get(st.p)?.capacity_hours ?? 40}
                        onBlur={(e) => { const v = Math.max(0, Math.min(80, +e.target.value || 0)); if (v !== profileById.get(st.p)?.capacity_hours) updateProfile(st.p, { capacity_hours: v }); }} />
                    ) : (profileById.get(st.p)?.capacity_hours ?? 40)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted note">
          As horas de cada atividade são distribuídas pelos dias úteis entre início e fim, e só a parte que cai no período entra na conta. Atividades sem datas contam na data de criação.
          {!canEditCap && " A capacidade semanal só pode ser alterada por quem tem papel de gerente."}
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
