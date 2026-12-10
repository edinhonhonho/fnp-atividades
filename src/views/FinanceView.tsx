import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Layers, Plus, Trash2 } from "lucide-react";
import { ColResize, useColWidths, type ColWidths } from "../components/colresize";
import { DateMenu, Popover, usePop } from "../components/ui";
import { useWorkspace } from "../lib/store";
import { STATUS_FIN, aPagar, brl, brlShort, parseMoney, somaVazia, useFinance, type Soma } from "../lib/finance";
import { fmtShort, toISO, todayT } from "../lib/dates";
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
function Th<K extends string>({ label, k, st, cw, className }: { label: string; k: K; st?: ReturnType<typeof useSort<K>>; cw: ColWidths; className?: string }) {
  const on = !!st && st.s.k === k;
  return (
    <th className={`${st ? "sortable " : ""}${className ?? ""}${on ? " on" : ""}`} onClick={st ? () => st.toggle(k) : undefined} aria-sort={on ? (st!.s.dir === 1 ? "ascending" : "descending") : undefined}>
      <span>{label}{on && (st!.s.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</span>
      <ColResize k={k} cw={cw} />
    </th>
  );
}
const Cols = ({ cw, keys }: { cw: ColWidths; keys: string[] }) => <colgroup>{keys.map((k) => <col key={k} style={{ width: cw.w[k] }} />)}</colgroup>;
const larguras = (keys: string[], ws: number[]) => Object.fromEntries(keys.map((k, i) => [k, ws[i]!]));
const K_PROJ = ["nome", "budget", "realizado", "pagar", "saldo", "uso"];
const K_CAT = ["nome", "budget", "realizado", "pagar", "saldo", "uso", "x"];
const K_LAN = ["date", "description", "cat", "amount", "status", "x"];
const D_PROJ = larguras(K_PROJ, [230, 130, 130, 210, 130, 160]);
const D_CAT = larguras(K_CAT, [220, 130, 120, 200, 120, 150, 44]);
const D_LAN = larguras(K_LAN, [120, 250, 180, 130, 210, 44]);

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

function Waffle({ budget, s }: { budget: number; s: Soma }) {
  const total = soma(s);
  const base = Math.max(budget, total, 1);
  const ordem = [
    ...(["realizado", "enviado", "atrasado", "planejado"] as const).map((k) => ({ label: ROT[k], v: s[k], c: COR[k] })),
    { label: "Saldo livre", v: Math.max(budget - total, 0), c: "#e3e8ee" },
  ];
  // 100 quadrados; maiores restos para fechar exatamente 100
  const raw = ordem.map((g) => (g.v / base) * 100);
  const n = raw.map(Math.floor);
  let falta = 100 - n.reduce((a, b) => a + b, 0);
  raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f).forEach(({ i }) => { if (falta > 0 && ordem[i]!.v > 0) { n[i]!++; falta--; } });
  const cel: { c: string; label: string; v: number }[] = [];
  ordem.forEach((g, i) => { for (let k = 0; k < n[i]!; k++) cel.push({ c: g.c, label: g.label, v: g.v }); });
  while (cel.length < 100) cel.push({ c: "#e3e8ee", label: "Saldo livre", v: 0 });
  const pct = budget ? Math.round((total / budget) * 100) : 0;
  const excedeu = budget > 0 && total > budget;
  return (
    <div className="waffle-wrap">
      <div className="waffle" role="img" aria-label={`${pct}% do orçamento comprometido`}>
        {cel.map((c, i) => <i key={i} style={{ background: c.c }} title={`${c.label}: ${brl(c.v)}`} />)}
      </div>
      <div className="w-side">
        <div className="w-big" style={{ color: excedeu ? "#c23b4e" : "#103758" }}>{budget ? `${pct}%` : "—"}<small>do orçamento comprometido</small></div>
        <ul className="d-leg">
          {ordem.map((g) => (
            <li key={g.label}><i style={{ background: g.c }} /><span>{g.label}</span><b>{brlShort(g.v)}</b><em>{budget ? `${Math.round((g.v / base) * 100)}%` : ""}</em></li>
          ))}
        </ul>
        <p className="w-note">Cada quadrado = {excedeu ? "1% do total gasto" : "1% do orçamento"}.{excedeu && <b> Excedeu o orçamento em {brl(total - budget)}.</b>}</p>
      </div>
    </div>
  );
}

function DateCell({ value, onPick }: { value: string | null; onPick: (d: string | null) => void }) {
  const pop = usePop();
  return (
    <>
      <button className="cell-btn" onClick={pop.open}>{value ? fmtShort(value) : <span className="muted">Vazio</span>}</button>
      {pop.anchor && <Popover anchor={pop.anchor} onClose={pop.close} width={272}><DateMenu value={value} onPick={(d) => { onPick(d); pop.close(); }} /></Popover>}
    </>
  );
}

function SitPill({ s }: { s: ExpenseStatus }) {
  return <span className="spill" style={{ ["--c" as string]: COR[s] }}><i />{ROT[s]}</span>;
}

function SitPicker({ value, onPick }: { value: ExpenseStatus; onPick: (s: ExpenseStatus) => void }) {
  const pop = usePop();
  return (
    <>
      <button className="spick" onClick={pop.open}><SitPill s={value} /><ChevronDown size={13} /></button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={250}>
          <div className="sit-menu">
            <div className="sm-h">Situação do lançamento</div>
            {STATUS_FIN.map((x) => (
              <button key={x.key} className="opt" onClick={() => { onPick(x.key); pop.close(); }}>
                <SitPill s={x.key} />
                {value === x.key && <Check className="ck" />}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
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
type Agrupar = "none" | "cat" | "status";

export function FinanceView({ mode, onManageProjects, toast }: { mode: "macro" | "projetos"; onManageProjects: () => void; toast: (m: string) => void }) {
  const { projects, area } = useWorkspace();
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const ativos = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const F = useFinance(ativos, toast);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | ExpenseStatus>("todos");
  const [filtroCat, setFiltroCat] = useState<string>("");
  const [agrupar, setAgrupar] = useState<Agrupar>(() => { try { const v = localStorage.getItem("f.fgroup"); return v === "cat" || v === "status" ? v : "none"; } catch { return "none"; } });
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const grpPop = usePop();
  const projeto = mode === "projetos" ? ativos.find((p) => p.id === qs.get("p")) ?? ativos[0] ?? null : null;
  const sP = useSort<"nome" | "budget" | "realizado" | "pagar" | "saldo">("nome");
  const sC = useSort<"nome" | "budget" | "realizado" | "pagar" | "saldo">("nome");
  const sL = useSort<"date" | "description" | "cat" | "amount" | "status">("date");
  const cwP = useColWidths("f.cw.fin.proj", D_PROJ);
  const cwC = useColWidths("f.cw.fin.cat", D_CAT);
  const cwL = useColWidths("f.cw.fin.lan", D_LAN);

  if (F.loading) return <div className="skeleton">{Array.from({ length: 4 }, (_, i) => <div key={i} />)}</div>;

  const exemplo = (
    <>
      <span className="grow" />
      {F.expenses.some((e) => e.notes === MARCA_EXEMPLO)
        ? <button className="more" onClick={() => { if (confirm("Remover os lançamentos e categorias de exemplo? O que você cadastrou não é afetado.")) void F.clearExamples(); }}>Remover exemplos</button>
        : <button className="more ex" onClick={() => void F.seedExamples()}>Carregar dados de exemplo</button>}
    </>
  );

  // ---------------------------------------------------------------- visão macro
  if (mode === "macro") {
    const tot = { budget: 0, ...somaVazia() };
    for (const t of F.totals.byProject.values()) { tot.budget += t.budget; for (const k of Object.keys(somaVazia()) as ExpenseStatus[]) tot[k] += t[k]; }
    const linhasP = ordenar(ativos, (p) => {
      const t = F.totals.byProject.get(p.id)!;
      return sP.s.k === "nome" ? p.name : sP.s.k === "budget" ? t.budget : sP.s.k === "realizado" ? t.realizado : sP.s.k === "pagar" ? aPagar(t) : t.budget - soma(t);
    }, sP.s.dir);
    return (
      <div className="fin">
        <div className="ftabs"><span className="ftitle">Todos os projetos</span>{exemplo}</div>
        <Resumo budget={tot.budget} s={tot} hint={`${ativos.length} projetos`} />
        <div className="fcard wide"><h4>Uso do orçamento</h4><Waffle budget={tot.budget} s={tot} /></div>
        <section className="fsec">
          <header><h3>Projetos</h3><p className="muted">Clique no título de uma coluna para ordenar e arraste a borda para ajustar a largura. Clique num projeto para abrir seus detalhes.</p></header>
          <div className="ftbl-wrap">
            <table className="ftbl fixed" style={{ width: K_PROJ.reduce((a, k) => a + (cwP.w[k] ?? 0), 0) }}>
              <Cols cw={cwP} keys={K_PROJ} />
              <thead>
                <tr>
                  <Th label="Projeto" k="nome" st={sP} cw={cwP} /><Th label="Orçamento" k="budget" st={sP} cw={cwP} className="r" /><Th label="Realizado" k="realizado" st={sP} cw={cwP} className="r" />
                  <Th label="A pagar" k="pagar" st={sP} cw={cwP} className="r" /><Th label="Saldo livre" k="saldo" st={sP} cw={cwP} className="r" /><Th label="Uso" k="uso" cw={cwP} />
                </tr>
              </thead>
              <tbody>
                {linhasP.map((p) => {
                  const t = F.totals.byProject.get(p.id)!;
                  const saldo = t.budget - soma(t);
                  return (
                    <tr key={p.id} className="click" onClick={() => nav(`/${area}/financas-projetos?p=${p.id}`)}>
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
          </div>
          {!ativos.length && <div className="empty">Nenhum projeto ainda. Crie projetos para controlar as finanças de cada um.</div>}
        </section>
        <Legend />
      </div>
    );
  }

  // ---------------------------------------------------------------- projetos específicos
  if (!projeto) {
    return (
      <div className="fin">
        <div className="ftabs"><button className="more" onClick={onManageProjects}><Plus size={13} /> Criar projeto</button></div>
        <div className="empty">Nenhum projeto ainda. Crie projetos para controlar as finanças de cada um.</div>
      </div>
    );
  }
  const t = F.totals.byProject.get(projeto.id) ?? { budget: 0, ...somaVazia() };
  const linhas = F.lines.filter((l) => l.project_id === projeto.id);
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
  const novoLanc = async (over: Partial<Expense> = {}) => {
    const l = linhas.find((x) => x.id === (over.line_id ?? filtroCat)) ?? linhas[0];
    if (!l) { toast("Crie primeiro uma categoria de orçamento."); return; }
    await F.addExpense({ project_id: projeto.id, line_id: l.id, description: "", amount: 0, date: hoje, status: "planejado", ...over });
  };
  const setAgr = (v: Agrupar) => { setAgrupar(v); try { localStorage.setItem("f.fgroup", v); } catch { /* ignora */ } };
  const grupos: { key: string; label: React.ReactNode; rows: Expense[]; prefill: Partial<Expense> }[] =
    agrupar === "cat"
      ? linhasOrd.map((l) => ({ key: l.id, label: <b>{l.category}</b>, rows: lancs.filter((e) => e.line_id === l.id), prefill: { line_id: l.id } })).filter((g) => g.rows.length || (!filtroCat && filtroStatus === "todos"))
      : agrupar === "status"
        ? STATUS_FIN.map((x) => ({ key: x.key, label: <SitPill s={x.key} />, rows: lancs.filter((e) => e.status === x.key), prefill: { status: x.key } as Partial<Expense> })).filter((g) => g.rows.length)
        : [];
  const nCols = K_LAN.length;
  const linhaLanc = (e: Expense) => <Lanc key={e.id} e={e} cats={linhas} onChange={(p) => void F.updateExpense(e.id, p)} onDelete={() => void F.deleteExpense(e.id)} />;

  return (
    <div className="fin">
      <div className="ftabs">
        {ativos.map((p) => (
          <button key={p.id} className={projeto.id === p.id ? "on" : ""} onClick={() => { nav(`/${area}/financas-projetos?p=${p.id}`); setFiltroCat(""); setFiltroStatus("todos"); }}>
            <i style={{ background: p.color }} />{p.name}
          </button>
        ))}
        <button className="more" onClick={onManageProjects}><Plus size={13} /> Projetos</button>
        {exemplo}
      </div>
      <Resumo budget={t.budget} s={t} hint={`${linhas.length} ${linhas.length === 1 ? "categoria" : "categorias"}`} />
      <div className="fcard wide"><h4>Uso do orçamento</h4><Waffle budget={t.budget} s={t} /></div>

      <section className="fsec">
        <header>
          <h3>Orçamento por categoria</h3>
          <p className="muted">Divida o valor do projeto em categorias. O orçamento total é a soma delas.</p>
        </header>
        <div className="ftbl-wrap">
          <table className="ftbl fixed" style={{ width: K_CAT.reduce((a, k) => a + (cwC.w[k] ?? 0), 0) }}>
            <Cols cw={cwC} keys={K_CAT} />
            <thead>
              <tr>
                <Th label="Categoria" k="nome" st={sC} cw={cwC} /><Th label="Orçado" k="budget" st={sC} cw={cwC} className="r" /><Th label="Realizado" k="realizado" st={sC} cw={cwC} className="r" />
                <Th label="A pagar" k="pagar" st={sC} cw={cwC} className="r" /><Th label="Saldo" k="saldo" st={sC} cw={cwC} className="r" /><Th label="Uso" k="uso" cw={cwC} /><th />
              </tr>
            </thead>
            <tbody>
              {linhasOrd.map((l) => {
                const k = kLine(l.id);
                const sd = l.amount - soma(k);
                return (
                  <tr key={l.id}>
                    <td><input className="cat-in" defaultValue={l.category} key={l.category} onBlur={(e) => e.target.value.trim() && e.target.value !== l.category && void F.updateLine(l.id, { category: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></td>
                    <td className="r"><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></td>
                    <td className="r">{brl(k.realizado)}</td>
                    <td className="r">{brl(aPagar(k))}{k.atrasado > 0 && <em className="late-tag" title={`${brl(k.atrasado)} em atraso`}>atrasado</em>}</td>
                    <td className={`r b${sd < 0 ? " neg" : ""}`}>{sd < 0 && <AlertTriangle size={13} />}{brl(sd)}</td>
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
        </div>
        <button className="add-row" onClick={() => void F.addLine(projeto.id)}><Plus size={14} /> Nova categoria</button>
      </section>

      <section className="fsec">
        <header className="row">
          <div>
            <h3>Lançamentos</h3>
            <p className="muted">Cada gasto numa categoria, do planejado até o pagamento realizado.</p>
          </div>
          <div className="ffilters">
            <button className={`fchip${agrupar !== "none" ? " on" : ""}`} onClick={grpPop.open}><Layers size={13} /> {agrupar === "none" ? "Agrupar" : agrupar === "cat" ? "Por categoria" : "Por situação"} <ChevronDown size={13} /></button>
            {grpPop.anchor && (
              <Popover anchor={grpPop.anchor} onClose={grpPop.close} width={200}>
                {([["none", "Sem agrupamento"], ["cat", "Categoria"], ["status", "Situação"]] as const).map(([k, l]) => (
                  <button key={k} className="opt" onClick={() => { setAgr(k); grpPop.close(); }}>{l}{agrupar === k && <Check className="ck" />}</button>
                ))}
              </Popover>
            )}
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
        <div className="ftbl-wrap">
          <table className="ftbl fixed" style={{ width: K_LAN.reduce((a, k) => a + (cwL.w[k] ?? 0), 0) }}>
            <Cols cw={cwL} keys={K_LAN} />
            <thead>
              <tr>
                <Th label="Data" k="date" st={sL} cw={cwL} /><Th label="Descrição" k="description" st={sL} cw={cwL} /><Th label="Categoria" k="cat" st={sL} cw={cwL} />
                <Th label="Valor" k="amount" st={sL} cw={cwL} className="r" /><Th label="Situação" k="status" st={sL} cw={cwL} /><th />
              </tr>
            </thead>
            {agrupar === "none" ? (
              <tbody>
                {lancs.map(linhaLanc)}
                {!lancs.length && <tr><td colSpan={nCols} className="empty-row">Nenhum lançamento{filtroStatus !== "todos" || filtroCat ? " neste filtro" : " ainda"}.</td></tr>}
              </tbody>
            ) : (
              grupos.map((g) => {
                const fechado = fechados.has(g.key);
                const sub = g.rows.reduce((a, e) => a + e.amount, 0);
                return (
                  <tbody key={g.key} className="grp">
                    <tr className="grp-head">
                      <td colSpan={nCols}>
                        <div className="gh">
                          <button className="fold" onClick={() => setFechados((c) => { const n = new Set(c); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })}>{fechado ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button>
                          {g.label}
                          <span className="muted">{g.rows.length}</span>
                          <span className="grow" />
                          <b className="gsum">{brl(sub)}</b>
                        </div>
                      </td>
                    </tr>
                    {!fechado && g.rows.map(linhaLanc)}
                    {!fechado && (
                      <tr className="grp-add"><td colSpan={nCols}><button className="add-row" onClick={() => void novoLanc(g.prefill)}><Plus size={14} /> Novo lançamento</button></td></tr>
                    )}
                  </tbody>
                );
              })
            )}
          </table>
        </div>
        {agrupar === "none" && (
          <div className="add-rows">
            <button className="add-row" onClick={() => void novoLanc({ status: "planejado" })}><Plus size={14} /> Gasto planejado</button>
            <button className="add-row" onClick={() => void novoLanc({ status: "realizado" })}><Plus size={14} /> Gasto realizado</button>
          </div>
        )}
        <span hidden>{hoje}</span>
      </section>
      <Legend />
    </div>
  );
}

function Lanc({ e, cats, onChange, onDelete }: { e: Expense; cats: { id: string; category: string }[]; onChange: (p: Partial<Expense>) => void; onDelete: () => void }) {
  return (
    <tr>
      <td><DateCell value={e.date} onPick={(d) => onChange({ date: d })} /></td>
      <td><input className="cat-in" defaultValue={e.description} key={e.description} placeholder="Descrição" onBlur={(ev) => ev.target.value !== e.description && onChange({ description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td>
        <select className="sel-in" value={e.line_id} onChange={(ev) => onChange({ line_id: ev.target.value })}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.category}</option>)}
        </select>
      </td>
      <td className="r"><Money value={e.amount} onCommit={(n) => onChange({ amount: n })} /></td>
      <td><SitPicker value={e.status} onPick={(s) => onChange({ status: s })} /></td>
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
