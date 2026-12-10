import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { STATUS_FIN, aPagar, brl, brlShort, parseMoney, somaVazia, useFinance, type Soma } from "../lib/finance";
import { MONTHS, toISO, todayT } from "../lib/dates";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import type { Expense, ExpenseStatus } from "../lib/types";
import "./finance.css";

const COR = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.color])) as Record<ExpenseStatus, string>;
const ROT = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.label])) as Record<ExpenseStatus, string>;
const ORDEM = (s: ExpenseStatus) => STATUS_FIN.findIndex((x) => x.key === s);
const soma = (s: Soma) => s.planejado + s.enviado + s.atrasado + s.realizado;

// ------------------------------------------------------------------ ordenação
type Dir = 1 | -1;
function useSort<K extends string>(k: K, dir: Dir = 1) {
  const [s, set] = useState<{ k: K; dir: Dir }>({ k, dir });
  const toggle = (nk: K) => set((c) => (c.k === nk ? { k: nk, dir: (-c.dir as Dir) } : { k: nk, dir: 1 }));
  return { s, toggle };
}
function ordenar<T>(rows: T[], get: (r: T) => string | number, dir: Dir) {
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
    return c * dir;
  });
}
function Th<K extends string>({ label, k, st, className, style }: { label: string; k: K; st: ReturnType<typeof useSort<K>>; className?: string; style?: React.CSSProperties }) {
  const on = st.s.k === k;
  return (
    <th className={`sortable ${className ?? ""}${on ? " on" : ""}`} style={style} onClick={() => st.toggle(k)} aria-sort={on ? (st.s.dir === 1 ? "ascending" : "descending") : "none"}>
      <span>{label}{on && (st.s.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</span>
    </th>
  );
}

// ------------------------------------------------------------------ componentes
function Money({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  return (
    <input
      className="money-in"
      inputMode="decimal"
      value={txt ?? brl(value)}
      onFocus={(e) => { setTxt(value ? String(value).replace(".", ",") : ""); e.target.select(); }}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={() => { if (txt !== null) { const n = parseMoney(txt); if (n !== value) onCommit(n); } setTxt(null); }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function Bar({ budget, s }: { budget: number; s: Soma }) {
  const total = soma(s);
  const base = Math.max(budget, total, 1);
  const over = total > budget && budget > 0;
  return (
    <div className={`fbar${over ? " over" : ""}`} title={STATUS_FIN.map((x) => `${x.label}: ${brl(s[x.key])}`).join("\n") + `\nOrçado: ${brl(budget)}`}>
      {(["realizado", "enviado", "atrasado", "planejado"] as const).map((k) => <i key={k} style={{ width: `${(s[k] / base) * 100}%`, background: COR[k] }} />)}
    </div>
  );
}

function Donut({ budget, s }: { budget: number; s: Soma }) {
  const total = soma(s);
  const livre = Math.max(budget - total, 0);
  const base = Math.max(budget, total, 1);
  const segs = [
    ...(["realizado", "enviado", "atrasado", "planejado"] as const).map((k) => ({ label: ROT[k], v: s[k], c: COR[k] })),
    { label: "Saldo livre", v: livre, c: "#e3e8ee" },
  ];
  const R = 70, C = 2 * Math.PI * R;
  let off = 0;
  const pct = budget ? Math.round((total / budget) * 100) : 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 180 180" width="176" height="176" role="img" aria-label={`${pct}% do orçamento comprometido`}>
        <g transform="rotate(-90 90 90)">
          <circle cx="90" cy="90" r={R} fill="none" stroke="#eef1f5" strokeWidth="22" />
          {segs.map((g, i) => {
            const len = (g.v / base) * C;
            const el = g.v > 0 && (
              <circle key={i} cx="90" cy="90" r={R} fill="none" stroke={g.c} strokeWidth="22" strokeDasharray={`${Math.max(len - 1.5, 0)} ${C}`} strokeDashoffset={-off}>
                <title>{`${g.label}: ${brl(g.v)}`}</title>
              </circle>
            );
            off += len;
            return el;
          })}
        </g>
        <text x="90" y="88" textAnchor="middle" className="d-big" fill={total > budget && budget ? "#c23b4e" : "#103758"}>{budget ? `${pct}%` : "—"}</text>
        <text x="90" y="106" textAnchor="middle" className="d-sm">do orçamento</text>
      </svg>
      <ul className="d-leg">
        {segs.map((g) => (
          <li key={g.label}><i style={{ background: g.c }} /><span>{g.label}</span><b>{brlShort(g.v)}</b></li>
        ))}
      </ul>
    </div>
  );
}

function Mensal({ byMonth }: { byMonth: Map<string, Soma> }) {
  const hoje = toISO(todayT()).slice(0, 7);
  const keys = [...byMonth.keys(), hoje].sort();
  const addM = (k: string, n: number) => { const [y, m] = k.split("-").map(Number); const d = new Date(Date.UTC(y!, m! - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const meses: string[] = [];
  for (let k = keys[0]!; k <= keys[keys.length - 1]! && meses.length < 18; k = addM(k, 1)) meses.push(k);
  const maxV = Math.max(...meses.map((m) => soma(byMonth.get(m) ?? somaVazia())), 1);
  const W = 640, H = 230, L = 52, B = 28, T = 10, Rr = 8;
  const bw = (W - L - Rr) / meses.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / maxV);
  const ticks = [0, 0.5, 1].map((f) => f * maxV);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mensal" role="img" aria-label="Gastos por mês, por situação">
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={L} x2={W - Rr} y1={y(t)} y2={y(t)} stroke="#e6eaf0" strokeDasharray={i ? "3 4" : undefined} />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="ax">{t === 0 ? "0" : brlShort(t).replace("R$ ", "")}</text>
        </g>
      ))}
      {meses.map((m, i) => {
        const s = byMonth.get(m) ?? somaVazia();
        let acc = 0;
        const x = L + i * bw;
        const [yy, mm] = m.split("-");
        return (
          <g key={m}>
            {m === hoje && <rect x={x} y={T} width={bw} height={H - T - B} fill="#f3f7fd" />}
            {(["realizado", "enviado", "atrasado", "planejado"] as const).map((k) => {
              const h = (s[k] / maxV) * (H - T - B);
              const yTop = y(acc + s[k]);
              acc += s[k];
              return h > 0 ? <rect key={k} x={x + (bw - Math.min(bw * 0.64, 60)) / 2} y={yTop} width={Math.min(bw * 0.64, 60)} height={Math.max(h - 1.5, 0.5)} rx={2} fill={COR[k]}><title>{`${MONTHS[+mm! - 1]}/${yy!.slice(2)} · ${ROT[k]}: ${brl(s[k])}`}</title></rect> : null;
            })}
            <text x={x + bw / 2} y={H - 9} textAnchor="middle" className={`ax${m === hoje ? " now" : ""}`}>{MONTHS[+mm! - 1]}{mm === "01" || i === 0 ? `/${yy!.slice(2)}` : ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

const Stat = ({ label, value, color, hint, tone }: { label: string; value: number; color?: string; hint?: string; tone?: "neg" | "pos" }) => (
  <div className="fstat">
    <span>{color && <i style={{ background: color }} />}{label}</span>
    <b className={tone}>{brl(value)}</b>
    {hint && <small>{hint}</small>}
  </div>
);

function Resumo({ budget, s, hint }: { budget: number; s: Soma; hint?: string }) {
  const livre = budget - soma(s);
  return (
    <div className="fstats">
      <Stat label="Orçamento" value={budget} hint={hint} />
      <Stat label="Realizado" value={s.realizado} color={COR.realizado} hint={budget ? `${Math.round((s.realizado / budget) * 100)}% do orçamento` : undefined} />
      <Stat label="Enviado para pagamento" value={s.enviado} color={COR.enviado} />
      <Stat label="Pagamento atrasado" value={s.atrasado} color={COR.atrasado} tone={s.atrasado > 0 ? "neg" : undefined} />
      <Stat label="Planejado" value={s.planejado} color={COR.planejado} hint="ainda a gastar" />
      <Stat label="Saldo livre" value={livre} tone={livre < 0 ? "neg" : "pos"} hint="sem destino" />
    </div>
  );
}

// ------------------------------------------------------------------ página
export function FinanceView({ onManageProjects, toast }: { onManageProjects: () => void; toast: (m: string) => void }) {
  const { projects } = useWorkspace();
  const ativos = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const F = useFinance(ativos, toast);
  const [sel, setSel] = useState<string | null>(null);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | ExpenseStatus>("todos");
  const [filtroCat, setFiltroCat] = useState<string>("");
  const projeto = ativos.find((p) => p.id === sel) ?? null;
  const sP = useSort<"nome" | "budget" | "realizado" | "pagar" | "saldo">("nome");
  const sC = useSort<"nome" | "budget" | "realizado" | "pagar" | "saldo">("nome");
  const sL = useSort<"date" | "description" | "cat" | "amount" | "status">("date");

  if (F.loading) return <div className="skeleton">{Array.from({ length: 4 }, (_, i) => <div key={i} />)}</div>;

  const tabs = (
    <div className="ftabs">
      <button className={!projeto ? "on" : ""} onClick={() => setSel(null)}>Todos os projetos</button>
      {ativos.map((p) => (
        <button key={p.id} className={projeto?.id === p.id ? "on" : ""} onClick={() => { setSel(p.id); setFiltroCat(""); setFiltroStatus("todos"); }}>
          <i style={{ background: p.color }} />{p.name}
        </button>
      ))}
      <button className="more" onClick={onManageProjects}><Plus size={13} /> Projetos</button>
      <span className="grow" />
      {F.expenses.some((e) => e.notes === MARCA_EXEMPLO)
        ? <button className="more" onClick={() => { if (confirm("Remover os lançamentos e categorias de exemplo? O que você cadastrou não é afetado.")) void F.clearExamples(); }}>Remover exemplos</button>
        : <button className="more ex" onClick={() => void F.seedExamples()}>Carregar dados de exemplo</button>}
    </div>
  );

  const graficos = (budget: number, s: Soma, byMonth: Map<string, Soma>) => (
    <div className="fcharts">
      <div className="fcard"><h4>Uso do orçamento</h4><Donut budget={budget} s={s} /></div>
      <div className="fcard grow"><h4>Gastos por mês <small>por situação</small></h4><Mensal byMonth={byMonth} /></div>
    </div>
  );

  // ---------------------------------------------------------------- visão geral
  if (!projeto) {
    const tot = { budget: 0, ...somaVazia() };
    for (const t of F.totals.byProject.values()) { tot.budget += t.budget; for (const k of Object.keys(somaVazia()) as ExpenseStatus[]) tot[k] += t[k]; }
    const linhasP = ordenar(ativos, (p) => {
      const t = F.totals.byProject.get(p.id)!;
      return sP.s.k === "nome" ? p.name : sP.s.k === "budget" ? t.budget : sP.s.k === "realizado" ? t.realizado : sP.s.k === "pagar" ? aPagar(t) : t.budget - soma(t);
    }, sP.s.dir);
    return (
      <div className="fin">
        {tabs}
        <Resumo budget={tot.budget} s={tot} hint={`${ativos.length} projetos`} />
        {graficos(tot.budget, tot, F.totals.byMonth)}
        <section className="fsec">
          <header><h3>Projetos</h3><p className="muted">Clique no título de uma coluna para ordenar. Clique num projeto para ver as categorias e os lançamentos.</p></header>
          <table className="ftbl">
            <thead>
              <tr>
                <Th label="Projeto" k="nome" st={sP} /><Th label="Orçamento" k="budget" st={sP} className="r" /><Th label="Realizado" k="realizado" st={sP} className="r" />
                <Th label="A pagar" k="pagar" st={sP} className="r" /><Th label="Saldo livre" k="saldo" st={sP} className="r" /><th style={{ width: 200 }}>Uso</th>
              </tr>
            </thead>
            <tbody>
              {linhasP.map((p) => {
                const t = F.totals.byProject.get(p.id)!;
                const saldo = t.budget - soma(t);
                return (
                  <tr key={p.id} className="click" onClick={() => setSel(p.id)}>
                    <td><span className="ptag"><i style={{ background: p.color }} />{p.name}</span></td>
                    <td className="r">{brl(t.budget)}</td>
                    <td className="r">{brl(t.realizado)}</td>
                    <td className="r">{brl(aPagar(t))}{t.atrasado > 0 && <em className="late-tag" title={`${brl(t.atrasado)} em atraso`}>atrasado</em>}</td>
                    <td className={`r b${saldo < 0 ? " neg" : ""}`}>{brl(saldo)}</td>
                    <td><Bar budget={t.budget} s={t} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!ativos.length && <div className="empty">Nenhum projeto ainda. Crie projetos para controlar as finanças de cada um.</div>}
        </section>
        <Legend />
      </div>
    );
  }

  // ---------------------------------------------------------------- um projeto
  const t = F.totals.byProject.get(projeto.id) ?? { budget: 0, ...somaVazia() };
  const linhas = F.lines.filter((l) => l.project_id === projeto.id);
  const mensal = new Map<string, Soma>();
  for (const e of F.expenses) if (e.project_id === projeto.id && e.date) { const m = e.date.slice(0, 7); const x = mensal.get(m) ?? somaVazia(); x[e.status] += e.amount; mensal.set(m, x); }
  const kLine = (id: string) => F.totals.byLine.get(id) ?? somaVazia();
  const linhasOrd = ordenar(linhas, (l) => {
    const k = kLine(l.id);
    return sC.s.k === "nome" ? l.category : sC.s.k === "budget" ? l.amount : sC.s.k === "realizado" ? k.realizado : sC.s.k === "pagar" ? aPagar(k) : l.amount - soma(k);
  }, sC.s.dir);
  const catNome = (id: string) => linhas.find((l) => l.id === id)?.category ?? "";
  const lancs = ordenar(
    F.expenses.filter((e) => e.project_id === projeto.id && (filtroStatus === "todos" || e.status === filtroStatus) && (!filtroCat || e.line_id === filtroCat)),
    (e) => (sL.s.k === "date" ? e.date ?? "9999" : sL.s.k === "description" ? e.description : sL.s.k === "cat" ? catNome(e.line_id) : sL.s.k === "amount" ? e.amount : ORDEM(e.status)),
    sL.s.dir,
  );
  const hoje = toISO(todayT());
  const novoLanc = async (status: ExpenseStatus) => {
    const l = linhas.find((x) => x.id === filtroCat) ?? linhas[0];
    if (!l) { toast("Crie primeiro uma categoria de orçamento."); return; }
    await F.addExpense({ project_id: projeto.id, line_id: l.id, description: "", amount: 0, date: hoje, status });
  };

  return (
    <div className="fin">
      {tabs}
      <Resumo budget={t.budget} s={t} hint={`${linhas.length} ${linhas.length === 1 ? "categoria" : "categorias"}`} />
      {graficos(t.budget, t, mensal)}

      <section className="fsec">
        <header>
          <h3>Orçamento por categoria</h3>
          <p className="muted">Divida o valor do projeto em categorias. O orçamento total é a soma delas.</p>
        </header>
        <table className="ftbl">
          <thead>
            <tr>
              <Th label="Categoria" k="nome" st={sC} /><Th label="Orçado" k="budget" st={sC} className="r" /><Th label="Realizado" k="realizado" st={sC} className="r" />
              <Th label="A pagar" k="pagar" st={sC} className="r" /><Th label="Saldo" k="saldo" st={sC} className="r" /><th style={{ width: 170 }}>Uso</th><th style={{ width: 36 }} />
            </tr>
          </thead>
          <tbody>
            {linhasOrd.map((l) => {
              const k = kLine(l.id);
              const s = l.amount - soma(k);
              return (
                <tr key={l.id}>
                  <td><input className="cat-in" defaultValue={l.category} key={l.category} onBlur={(e) => e.target.value.trim() && e.target.value !== l.category && void F.updateLine(l.id, { category: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></td>
                  <td className="r"><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></td>
                  <td className="r">{brl(k.realizado)}</td>
                  <td className="r">{brl(aPagar(k))}{k.atrasado > 0 && <em className="late-tag" title={`${brl(k.atrasado)} em atraso`}>atrasado</em>}</td>
                  <td className={`r b${s < 0 ? " neg" : ""}`}>{s < 0 && <AlertTriangle size={13} />}{brl(s)}</td>
                  <td><Bar budget={l.amount} s={k} /></td>
                  <td><button className="icon-del" title="Excluir categoria" onClick={() => void F.deleteLine(l.id)}><Trash2 size={14} /></button></td>
                </tr>
              );
            })}
            {linhas.length > 0 && (
              <tr className="tot">
                <td>Total</td><td className="r">{brl(t.budget)}</td><td className="r">{brl(t.realizado)}</td><td className="r">{brl(aPagar(t))}</td>
                <td className={`r${t.budget - soma(t) < 0 ? " neg" : ""}`}>{brl(t.budget - soma(t))}</td><td /><td />
              </tr>
            )}
          </tbody>
        </table>
        <button className="add-row" onClick={() => void F.addLine(projeto.id)}><Plus size={14} /> Nova categoria</button>
      </section>

      <section className="fsec">
        <header className="row">
          <div>
            <h3>Lançamentos</h3>
            <p className="muted">Cada gasto numa categoria, do planejado até o pagamento realizado. Clique no título de uma coluna para ordenar.</p>
          </div>
          <div className="ffilters">
            <select value={filtroCat} onChange={(e) => setFiltroCat(e.target.value)}>
              <option value="">Todas as categorias</option>
              {linhas.map((l) => <option key={l.id} value={l.id}>{l.category}</option>)}
            </select>
          </div>
        </header>
        <div className="schips">
          <button className={filtroStatus === "todos" ? "on" : ""} onClick={() => setFiltroStatus("todos")}>Todos</button>
          {STATUS_FIN.map((s) => (
            <button key={s.key} className={filtroStatus === s.key ? "on" : ""} onClick={() => setFiltroStatus(s.key)}><i style={{ background: s.color }} />{s.label}</button>
          ))}
        </div>
        <table className="ftbl">
          <thead>
            <tr>
              <Th label="Data" k="date" st={sL} style={{ width: 130 }} /><Th label="Descrição" k="description" st={sL} /><Th label="Categoria" k="cat" st={sL} style={{ width: 200 }} />
              <Th label="Valor" k="amount" st={sL} className="r" style={{ width: 150 }} /><Th label="Situação" k="status" st={sL} style={{ width: 210 }} /><th style={{ width: 36 }} />
            </tr>
          </thead>
          <tbody>
            {lancs.map((e) => <Lanc key={e.id} e={e} cats={linhas} onChange={(p) => void F.updateExpense(e.id, p)} onDelete={() => void F.deleteExpense(e.id)} />)}
            {!lancs.length && <tr><td colSpan={6} className="empty-row">Nenhum lançamento{filtroStatus !== "todos" || filtroCat ? " neste filtro" : " ainda"}.</td></tr>}
          </tbody>
        </table>
        <div className="add-rows">
          <button className="add-row" onClick={() => void novoLanc("planejado")}><Plus size={14} /> Gasto planejado</button>
          <button className="add-row" onClick={() => void novoLanc("realizado")}><Plus size={14} /> Gasto realizado</button>
        </div>
        <span hidden>{hoje}</span>
      </section>
      <Legend />
    </div>
  );
}

function Lanc({ e, cats, onChange, onDelete }: { e: Expense; cats: { id: string; category: string }[]; onChange: (p: Partial<Expense>) => void; onDelete: () => void }) {
  return (
    <tr>
      <td><input type="date" className="date-in" value={e.date ?? ""} onChange={(ev) => onChange({ date: ev.target.value || null })} /></td>
      <td><input className="cat-in" defaultValue={e.description} key={e.description} placeholder="Descrição" onBlur={(ev) => ev.target.value !== e.description && onChange({ description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td>
        <select className="sel-in" value={e.line_id} onChange={(ev) => onChange({ line_id: ev.target.value })}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.category}</option>)}
        </select>
      </td>
      <td className="r"><Money value={e.amount} onCommit={(n) => onChange({ amount: n })} /></td>
      <td>
        <select className={`sit ${e.status}`} value={e.status} onChange={(ev) => onChange({ status: ev.target.value as ExpenseStatus })} style={{ ["--c" as string]: COR[e.status] }}>
          {STATUS_FIN.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </td>
      <td><button className="icon-del" title="Excluir lançamento" onClick={onDelete}><Trash2 size={14} /></button></td>
    </tr>
  );
}

function Legend() {
  return (
    <div className="flegend">
      {STATUS_FIN.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
      <span><i className="free" />Saldo livre</span>
      <span className="muted">Valores em reais. “A pagar” soma planejado, enviado para pagamento e atrasado.</span>
    </div>
  );
}
