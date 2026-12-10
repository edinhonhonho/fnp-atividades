import { useMemo, useState } from "react";
import { AlertTriangle, CircleCheck, Clock, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { brl, parseMoney, useFinance } from "../lib/finance";
import { fmtShort, toISO, todayT } from "../lib/dates";
import type { Expense, ExpenseStatus } from "../lib/types";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import "./finance.css";

function Money({ value, onCommit, className = "" }: { value: number; onCommit: (n: number) => void; className?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  return (
    <input
      className={`money-in ${className}`}
      inputMode="decimal"
      value={txt ?? brl(value)}
      onFocus={(e) => { setTxt(value ? String(value).replace(".", ",") : ""); e.target.select(); }}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={() => { if (txt !== null) { const n = parseMoney(txt); if (n !== value) onCommit(n); } setTxt(null); }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function Bar({ budget, done, planned }: { budget: number; done: number; planned: number }) {
  const base = Math.max(budget, done + planned, 1);
  const over = done + planned > budget && budget > 0;
  return (
    <div className={`fbar${over ? " over" : ""}`} title={`Realizado ${brl(done)} · Planejado ${brl(planned)} · Orçado ${brl(budget)}`}>
      <i className="d" style={{ width: `${(done / base) * 100}%` }} />
      <i className="p" style={{ width: `${(planned / base) * 100}%` }} />
    </div>
  );
}

const Stat = ({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "neg" | "pos" }) => (
  <div className="fstat">
    <span>{label}</span>
    <b className={tone}>{brl(value)}</b>
    {hint && <small>{hint}</small>}
  </div>
);

export function FinanceView({ onManageProjects, toast }: { onManageProjects: () => void; toast: (m: string) => void }) {
  const { projects } = useWorkspace();
  const ativos = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const F = useFinance(ativos, toast);
  const [sel, setSel] = useState<string | null>(null);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | ExpenseStatus>("todos");
  const [filtroCat, setFiltroCat] = useState<string>("");
  const projeto = ativos.find((p) => p.id === sel) ?? null;

  if (F.loading) return <div className="skeleton">{Array.from({ length: 4 }, (_, i) => <div key={i} />)}</div>;

  // ---------------------------------------------------------------- visão geral
  const tot = [...F.totals.byProject.values()].reduce((a, t) => ({ budget: a.budget + t.budget, done: a.done + t.done, planned: a.planned + t.planned }), { budget: 0, done: 0, planned: 0 });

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

  if (!projeto) {
    return (
      <div className="fin">
        {tabs}
        <div className="fstats">
          <Stat label="Orçamento total" value={tot.budget} />
          <Stat label="Realizado" value={tot.done} hint={tot.budget ? `${Math.round((tot.done / tot.budget) * 100)}% do orçamento` : undefined} />
          <Stat label="Planejado" value={tot.planned} hint="ainda a gastar" />
          <Stat label="Saldo livre" value={tot.budget - tot.done - tot.planned} tone={tot.budget - tot.done - tot.planned < 0 ? "neg" : "pos"} hint="orçamento − realizado − planejado" />
        </div>
        <table className="ftbl">
          <thead>
            <tr><th>Projeto</th><th className="r">Orçamento</th><th className="r">Realizado</th><th className="r">Planejado</th><th className="r">Saldo livre</th><th style={{ width: 200 }}>Uso</th></tr>
          </thead>
          <tbody>
            {ativos.map((p) => {
              const t = F.totals.byProject.get(p.id)!;
              const saldo = t.budget - t.done - t.planned;
              return (
                <tr key={p.id} className="click" onClick={() => setSel(p.id)}>
                  <td><span className="ptag"><i style={{ background: p.color }} />{p.name}</span></td>
                  <td className="r">{brl(t.budget)}</td>
                  <td className="r">{brl(t.done)}</td>
                  <td className="r">{brl(t.planned)}</td>
                  <td className={`r b${saldo < 0 ? " neg" : ""}`}>{brl(saldo)}</td>
                  <td><Bar budget={t.budget} done={t.done} planned={t.planned} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!ativos.length && <div className="empty">Nenhum projeto ainda. Crie projetos para controlar as finanças de cada um.</div>}
        <Legend />
      </div>
    );
  }

  // ---------------------------------------------------------------- um projeto
  const t = F.totals.byProject.get(projeto.id) ?? { budget: 0, done: 0, planned: 0 };
  const saldo = t.budget - t.done - t.planned;
  const linhas = F.lines.filter((l) => l.project_id === projeto.id).sort((a, b) => a.position - b.position);
  const lancs = F.expenses
    .filter((e) => e.project_id === projeto.id && (filtroStatus === "todos" || e.status === filtroStatus) && (!filtroCat || e.line_id === filtroCat))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const hoje = toISO(todayT());

  const novoLanc = async (status: ExpenseStatus) => {
    const l = linhas.find((x) => x.id === filtroCat) ?? linhas[0];
    if (!l) { toast("Crie primeiro uma categoria de orçamento."); return; }
    await F.addExpense({ project_id: projeto.id, line_id: l.id, description: "", amount: 0, date: hoje, status });
  };

  return (
    <div className="fin">
      {tabs}
      <div className="fstats">
        <Stat label="Orçamento do projeto" value={t.budget} hint={`${linhas.length} ${linhas.length === 1 ? "categoria" : "categorias"}`} />
        <Stat label="Realizado" value={t.done} hint={t.budget ? `${Math.round((t.done / t.budget) * 100)}% do orçamento` : undefined} />
        <Stat label="Planejado" value={t.planned} hint="ainda a gastar" />
        <Stat label="Saldo livre" value={saldo} tone={saldo < 0 ? "neg" : "pos"} hint="orçamento − realizado − planejado" />
      </div>

      <section className="fsec">
        <header>
          <h3>Orçamento por categoria</h3>
          <p className="muted">Divida o valor do projeto em categorias. O orçamento total é a soma delas.</p>
        </header>
        <table className="ftbl">
          <thead>
            <tr><th>Categoria</th><th className="r">Orçado</th><th className="r">Realizado</th><th className="r">Planejado</th><th className="r">Saldo</th><th style={{ width: 170 }}>Uso</th><th style={{ width: 36 }} /></tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const k = F.totals.byLine.get(l.id) ?? { done: 0, planned: 0 };
              const s = l.amount - k.done - k.planned;
              return (
                <tr key={l.id}>
                  <td><input className="cat-in" defaultValue={l.category} key={l.category} onBlur={(e) => e.target.value.trim() && e.target.value !== l.category && void F.updateLine(l.id, { category: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></td>
                  <td className="r"><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></td>
                  <td className="r">{brl(k.done)}</td>
                  <td className="r">{brl(k.planned)}</td>
                  <td className={`r b${s < 0 ? " neg" : ""}`}>{s < 0 && <AlertTriangle size={13} />}{brl(s)}</td>
                  <td><Bar budget={l.amount} done={k.done} planned={k.planned} /></td>
                  <td><button className="icon-del" title="Excluir categoria" onClick={() => void F.deleteLine(l.id)}><Trash2 size={14} /></button></td>
                </tr>
              );
            })}
            {linhas.length > 0 && (
              <tr className="tot">
                <td>Total</td><td className="r">{brl(t.budget)}</td><td className="r">{brl(t.done)}</td><td className="r">{brl(t.planned)}</td><td className={`r${saldo < 0 ? " neg" : ""}`}>{brl(saldo)}</td><td /><td />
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
            <p className="muted">Gastos já realizados e gastos planejados, cada um numa categoria.</p>
          </div>
          <div className="ffilters">
            <div className="seg">
              {(["todos", "realizado", "planejado"] as const).map((s) => (
                <button key={s} className={filtroStatus === s ? "on" : ""} onClick={() => setFiltroStatus(s)}>{s === "todos" ? "Todos" : s === "realizado" ? "Realizados" : "Planejados"}</button>
              ))}
            </div>
            <select value={filtroCat} onChange={(e) => setFiltroCat(e.target.value)}>
              <option value="">Todas as categorias</option>
              {linhas.map((l) => <option key={l.id} value={l.id}>{l.category}</option>)}
            </select>
          </div>
        </header>
        <table className="ftbl">
          <thead>
            <tr><th style={{ width: 130 }}>Data</th><th>Descrição</th><th style={{ width: 200 }}>Categoria</th><th className="r" style={{ width: 150 }}>Valor</th><th style={{ width: 130 }}>Situação</th><th style={{ width: 36 }} /></tr>
          </thead>
          <tbody>
            {lancs.map((e) => <Lanc key={e.id} e={e} hoje={hoje} cats={linhas} onChange={(p) => void F.updateExpense(e.id, p)} onDelete={() => void F.deleteExpense(e.id)} />)}
            {!lancs.length && <tr><td colSpan={6} className="empty-row">Nenhum lançamento{filtroStatus !== "todos" || filtroCat ? " neste filtro" : " ainda"}.</td></tr>}
          </tbody>
        </table>
        <div className="add-rows">
          <button className="add-row" onClick={() => void novoLanc("planejado")}><Plus size={14} /> Gasto planejado</button>
          <button className="add-row" onClick={() => void novoLanc("realizado")}><Plus size={14} /> Gasto realizado</button>
        </div>
      </section>
      <Legend />
    </div>
  );
}

function Lanc({ e, hoje, cats, onChange, onDelete }: { e: Expense; hoje: string; cats: { id: string; category: string }[]; onChange: (p: Partial<Expense>) => void; onDelete: () => void }) {
  const atrasado = e.status === "planejado" && !!e.date && e.date < hoje;
  return (
    <tr>
      <td><input type="date" className="date-in" value={e.date ?? ""} onChange={(ev) => onChange({ date: ev.target.value || null })} title={e.date ? fmtShort(e.date) : ""} /></td>
      <td><input className="cat-in" defaultValue={e.description} key={e.description} placeholder="Descrição" onBlur={(ev) => ev.target.value !== e.description && onChange({ description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td>
        <select className="sel-in" value={e.line_id} onChange={(ev) => onChange({ line_id: ev.target.value })}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.category}</option>)}
        </select>
      </td>
      <td className="r"><Money value={e.amount} onCommit={(n) => onChange({ amount: n })} /></td>
      <td>
        <button className={`sit ${e.status}${atrasado ? " late" : ""}`} onClick={() => onChange({ status: e.status === "realizado" ? "planejado" : "realizado" })} title="Clique para alternar entre planejado e realizado">
          {e.status === "realizado" ? <CircleCheck size={13} /> : <Clock size={13} />}
          {e.status === "realizado" ? "Realizado" : atrasado ? "Planejado · vencido" : "Planejado"}
        </button>
      </td>
      <td><button className="icon-del" title="Excluir lançamento" onClick={onDelete}><Trash2 size={14} /></button></td>
    </tr>
  );
}

function Legend() {
  return (
    <div className="flegend">
      <span><i className="d" /> Realizado</span>
      <span><i className="p" /> Planejado</span>
      <span><i className="free" /> Saldo livre</span>
      <span className="muted">Valores em reais.</span>
    </div>
  );
}
