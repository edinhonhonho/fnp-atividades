import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowUp, Banknote, Calendar, Check, ChevronDown, ChevronRight, CircleDot, Layers, Plus, Tag, Trash2, Type } from "lucide-react";
import { ColResize, useColWidths, type ColWidths } from "../components/colresize";
import { DateMenu, Popover, usePop } from "../components/ui";
import { useWorkspace } from "../lib/store";
import { STATUS_FIN, aPagar, brl, parseMoney, somaVazia, useFinance, type Soma } from "../lib/finance";
import { fmtShort, toISO, todayT } from "../lib/dates";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import type { BudgetLine, Expense, ExpenseStatus } from "../lib/types";
import "./finance.css";

const COR = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.color])) as Record<ExpenseStatus, string>;
const ROT = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.label])) as Record<ExpenseStatus, string>;
const ORDEM = (s: ExpenseStatus) => STATUS_FIN.findIndex((x) => x.key === s);
const soma = (s: Soma) => s.planejado + s.enviado + s.atrasado + s.realizado;
const CAT_COLORS = ["#2563b0", "#e0a213", "#1c8846", "#8a5cc2", "#d1495b", "#0f9fb0", "#a8702a", "#5b6b7f"];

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
    <th className={`${st ? "sortable " : ""}${className ?? ""}${on ? " on" : ""}`} onClick={st ? () => st.toggle(k) : undefined}>
      <span>{label}{on && (st!.s.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</span>
      <ColResize k={k} cw={cw} />
    </th>
  );
}
const Cols = ({ cw, keys }: { cw: ColWidths; keys: string[] }) => <colgroup>{keys.map((k) => <col key={k} style={{ width: cw.w[k] }} />)}</colgroup>;
const larguras = (keys: string[], ws: number[]) => Object.fromEntries(keys.map((k, i) => [k, ws[i]!]));
const K_PROJ = ["nome", "budget", "realizado", "pagar", "saldo", "uso"];
const K_LAN = ["date", "description", "cat", "amount", "status", "x"];
const D_PROJ = larguras(K_PROJ, [230, 130, 130, 210, 130, 160]);
const D_LAN = larguras(K_LAN, [120, 300, 190, 140, 200, 44]);

// ------------------------------------------------------------------ componentes
function Money({ value, onCommit, className = "money-in" }: { value: number; onCommit: (n: number) => void; className?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  return (
    <input
      className={className}
      inputMode="decimal"
      value={txt ?? brl(value)}
      onClick={(e) => e.stopPropagation()}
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

/** Waffle: 100 quadrados, cada um 1% do orçamento (ou do total gasto, se passou do orçamento). */
function Waffle({ budget, s }: { budget: number; s: Soma }) {
  const total = soma(s);
  const base = Math.max(budget, total, 1);
  const ordem = [
    ...(["realizado", "enviado", "atrasado", "planejado"] as const).map((k) => ({ label: ROT[k], v: s[k], c: COR[k] })),
    { label: "Saldo livre", v: Math.max(budget - total, 0), c: "#e3e8ee" },
  ];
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
    <>
      <div className="waffle" role="img" aria-label={`${pct}% do orçamento comprometido`}>
        {cel.map((c, i) => <i key={i} style={{ background: c.c }} title={`${c.label}: ${brl(c.v)}`} />)}
      </div>
      <div className="w-foot">
        <span className="w-big" style={{ color: excedeu ? "#c23b4e" : "#103758" }}>{budget ? `${pct}%` : "—"}</span>
        <span className="w-sub">do orçamento comprometido</span>
      </div>
      <p className="w-note">Cada quadrado = {excedeu ? "1% do total gasto." : "1% do orçamento."}{excedeu && <b> Excedeu em {brl(total - budget)}.</b>}</p>
    </>
  );
}

function linhasResumo(budget: number, s: Soma) {
  const livre = budget - soma(s);
  return [
    { label: "Realizado", v: s.realizado, c: COR.realizado, tone: undefined as string | undefined },
    { label: "Enviado para pagamento", v: s.enviado, c: COR.enviado, tone: undefined },
    { label: "Pagamento atrasado", v: s.atrasado, c: COR.atrasado, tone: s.atrasado > 0 ? "neg" : undefined },
    { label: "Planejado", v: s.planejado, c: COR.planejado, tone: undefined },
    { label: "Saldo livre", v: livre, c: "#d5dbe3", tone: livre < 0 ? "neg" : undefined },
  ];
}

function SumCard({ budget, s, hint, compact }: { budget: number; s: Soma; hint?: string; compact?: boolean }) {
  const base = Math.max(budget, soma(s), 1);
  const pc = (v: number) => (budget ? `${Math.round((v / budget) * 100)}%` : "—");
  return (
    <div className={`fcard fsum${compact ? " compact" : ""}`}>
      <div className="fsum-top"><div><small>Orçamento{hint ? ` · ${hint}` : ""}</small><b>{brl(budget)}</b></div></div>
      <div className="fsum-rows">
        {linhasResumo(budget, s).map((l) => (
          <div key={l.label} className="fsum-row">
            <i style={{ background: l.c }} />
            <span>{l.label}</span>
            <div className="fsum-bar"><u style={{ width: `${Math.min(Math.max(l.v, 0) / base, 1) * 100}%`, background: l.c }} /></div>
            <b className={l.tone}>{brl(l.v)}</b>
            <em>{pc(l.v)}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function Hero({ budget, s, hint }: { budget: number; s: Soma; hint?: string }) {
  return (
    <div className="fhero">
      <div className="fcard"><h4>Uso do orçamento</h4><Waffle budget={budget} s={s} /></div>
      <SumCard budget={budget} s={s} hint={hint} />
    </div>
  );
}

/** Faixa única: total, barra empilhada e legenda em linha. */
function Strip({ budget, s, hint }: { budget: number; s: Soma; hint?: string }) {
  const base = Math.max(budget, soma(s), 1);
  const pct = budget ? Math.round((soma(s) / budget) * 100) : 0;
  const itens = linhasResumo(budget, s);
  return (
    <div className="fcard strip">
      <div className="strip-top">
        <div><small>Orçamento{hint ? ` · ${hint}` : ""}</small><b>{brl(budget)}</b></div>
        <div className="strip-pct"><b className={pct > 100 ? "neg" : ""}>{budget ? `${pct}%` : "—"}</b><small>comprometido</small></div>
      </div>
      <div className="strip-bar">
        {itens.map((i) => <u key={i.label} title={`${i.label}: ${brl(i.v)}`} style={{ width: `${(Math.max(i.v, 0) / base) * 100}%`, background: i.c }} />)}
      </div>
      <div className="strip-leg">
        {itens.map((i) => (
          <div key={i.label}><i style={{ background: i.c }} /><span>{i.label}</span><b className={i.tone}>{brl(i.v)}</b><em>{budget ? `${Math.round((i.v / budget) * 100)}%` : "—"}</em></div>
        ))}
      </div>
    </div>
  );
}

function DateCell({ value, onPick }: { value: string | null; onPick: (d: string | null) => void }) {
  const pop = usePop();
  return (
    <>
      <button className="cell-btn" onClick={pop.open}>{value ? fmtShort(value) : <span className="muted ph">Vazio</span>}</button>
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
      <button className="cell-btn" onClick={pop.open}><SitPill s={value} /></button>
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

function CatPill({ nome, cor }: { nome: string; cor: string }) {
  return <span className="cpill" style={{ ["--c" as string]: cor }}><i /><span>{nome}</span></span>;
}

/** Seletor de categoria: lista com cor, busca e criação de categoria nova. */
function CatMenu({ linhas, cor, value, onPick, onCreate, todas, onClose }: { linhas: BudgetLine[]; cor: (id: string) => string; value: string; onPick: (id: string) => void; onCreate?: (nome: string) => Promise<string | null>; todas?: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [novo, setNovo] = useState("");
  const lista = linhas.filter((l) => l.category.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="cat-menu">
      <div className="sm-h">Categoria</div>
      {linhas.length > 6 && <input className="cm-search" autoFocus placeholder="Buscar categoria…" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="cm-list">
        {todas && <button className="opt" onClick={() => { onPick(""); onClose(); }}>Todas as categorias{value === "" && <Check className="ck" />}</button>}
        {lista.map((l) => (
          <button key={l.id} className="opt" onClick={() => { onPick(l.id); onClose(); }}>
            <i className="cm-sw" style={{ background: cor(l.id) }} />
            {l.category}
            {value === l.id && <Check className="ck" />}
          </button>
        ))}
        {!lista.length && <div className="muted" style={{ padding: "8px" }}>Nenhuma categoria.</div>}
      </div>
      {onCreate && (
        <form className="cm-new" onSubmit={async (e) => { e.preventDefault(); const n = novo.trim(); if (!n) return; const id = await onCreate(n); if (id) { onPick(id); onClose(); } }}>
          <input placeholder="Nova categoria…" value={novo} onChange={(e) => setNovo(e.target.value)} />
          <button className="cm-go" type="submit">Criar</button>
        </form>
      )}
    </div>
  );
}

function CatPicker({ linhas, cor, value, onPick, onCreate, trigger }: { linhas: BudgetLine[]; cor: (id: string) => string; value: string; onPick: (id: string) => void; onCreate?: (nome: string) => Promise<string | null>; trigger: (open: (e: { currentTarget: HTMLElement }) => void) => React.ReactNode }) {
  const pop = usePop();
  return (
    <>
      {trigger(pop.open)}
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={260}>
          <CatMenu linhas={linhas} cor={cor} value={value} onPick={onPick} onCreate={onCreate} todas={!onCreate} onClose={pop.close} />
        </Popover>
      )}
    </>
  );
}

type Agrupar = "none" | "cat" | "status";
type LK = "date" | "description" | "cat" | "amount" | "status";

function LTh({ label, k, icon, st, cw, right }: { label: string; k: LK; icon: React.ReactNode; st: ReturnType<typeof useSort<LK>>; cw: ColWidths; right?: boolean }) {
  const on = st.s.k === k;
  return (
    <th onClick={() => st.toggle(k)}>
      <div className="th-in" style={right ? { justifyContent: "flex-end" } : undefined}>
        {icon}<span>{label}</span>{on && <span className="srt">{st.s.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}</span>}
      </div>
      <ColResize k={k} cw={cw} />
    </th>
  );
}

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
  const sC = useSort<"nome" | "budget" | "usado" | "saldo">("nome");
  const sL = useSort<LK>("date");
  const cwP = useColWidths("f.cw.fin.proj", D_PROJ);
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
        <Hero budget={tot.budget} s={tot} hint={`${ativos.length} ${ativos.length === 1 ? "projeto" : "projetos"}`} />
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
  const corCat = (id: string) => CAT_COLORS[Math.max(0, linhas.findIndex((l) => l.id === id)) % CAT_COLORS.length]!;
  const kLine = (id: string) => F.totals.byLine.get(id) ?? somaVazia();
  const linhasOrd = ordenar(linhas, (l) => {
    const k = kLine(l.id);
    return sC.s.k === "nome" ? l.category : sC.s.k === "budget" ? l.amount : sC.s.k === "usado" ? (l.amount ? soma(k) / l.amount : soma(k) ? 9e9 : 0) : l.amount - soma(k);
  }, sC.s.dir);
  const catNome = (id: string) => linhas.find((l) => l.id === id)?.category ?? "";
  const lancs = ordenar(
    F.expenses.filter((e) => e.project_id === projeto.id && (filtroStatus === "todos" || e.status === filtroStatus) && (!filtroCat || e.line_id === filtroCat)),
    (e) => (sL.s.k === "date" ? e.date ?? "9999" : sL.s.k === "description" ? e.description : sL.s.k === "cat" ? catNome(e.line_id) : sL.s.k === "amount" ? e.amount : ORDEM(e.status)),
    sL.s.dir,
  );
  const hoje = toISO(todayT());
  const novaCategoria = async (nome = "Nova categoria") => (await F.addLine(projeto.id, nome))?.id ?? null;
  const novoLanc = async (over: Partial<Expense> = {}) => {
    const l = linhas.find((x) => x.id === (over.line_id ?? filtroCat)) ?? linhas[0];
    if (!l) { toast("Crie primeiro uma categoria de orçamento."); return; }
    await F.addExpense({ project_id: projeto.id, line_id: l.id, description: "", amount: 0, date: hoje, status: "planejado", ...over });
  };
  const setAgr = (v: Agrupar) => { setAgrupar(v); try { localStorage.setItem("f.fgroup", v); } catch { /* ignora */ } };
  const grupos: { key: string; label: React.ReactNode; rows: Expense[]; prefill: Partial<Expense> }[] =
    agrupar === "cat"
      ? linhasOrd.map((l) => ({ key: l.id, label: <CatPill nome={l.category} cor={corCat(l.id)} />, rows: lancs.filter((e) => e.line_id === l.id), prefill: { line_id: l.id } })).filter((g) => g.rows.length || (!filtroCat && filtroStatus === "todos"))
      : agrupar === "status"
        ? STATUS_FIN.map((x) => ({ key: x.key, label: <SitPill s={x.key} />, rows: lancs.filter((e) => e.status === x.key), prefill: { status: x.key } as Partial<Expense> })).filter((g) => g.rows.length)
        : [];
  const nCols = K_LAN.length;
  const total = lancs.reduce((a, e) => a + e.amount, 0);
  const linhaLanc = (e: Expense) => (
    <Lanc key={e.id} e={e} cats={linhas} cor={corCat} onCreate={novaCategoria} onChange={(p) => void F.updateExpense(e.id, p)} onDelete={() => void F.deleteExpense(e.id)} />
  );


  const v = ["a", "b", "c", "d"].includes(qs.get("v") ?? "") ? (qs.get("v") as "a" | "b" | "c" | "d") : "atual";
  const hintCat = `${linhas.length} ${linhas.length === 1 ? "categoria" : "categorias"}`;
  const irProjeto = (id: string) => nav(`/${area}/financas-projetos?p=${id}${v === "atual" ? "" : `&v=${v}`}`);
  const trocaV = (x: string) => nav(`/${area}/financas-projetos?p=${projeto.id}${x === "atual" ? "" : `&v=${x}`}`);

  const catsAtual = (
      <section className="fsec">
        <header className="row">
          <div>
            <h3>Orçamento por categoria</h3>
            <p className="muted">O orçamento do projeto é a soma das categorias. Clique numa categoria para filtrar os lançamentos.</p>
          </div>
          <div className="fsec-tools">
            <CatSort st={sC} />
          </div>
        </header>
        <div className="cats">
          {linhasOrd.map((l) => {
            const k = kLine(l.id);
            const usado = soma(k);
            const sd = l.amount - usado;
            const pct = l.amount ? Math.round((usado / l.amount) * 100) : usado ? 100 : 0;
            const cc = corCat(l.id);
            return (
              <div key={l.id} className={`cat${filtroCat === l.id ? " sel" : ""}`} style={{ ["--cc" as string]: cc }} onClick={() => setFiltroCat(filtroCat === l.id ? "" : l.id)}>
                <div className="cat-top">
                  <i className="sw" />
                  <input className="cat-name" defaultValue={l.category} key={l.category} onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== l.category && void F.updateLine(l.id, { category: e.target.value.trim() })}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
                  {k.atrasado > 0 && <em className="late-tag" title={`${brl(k.atrasado)} em atraso`}>atrasado</em>}
                  <button className="icon-del" title="Excluir categoria" onClick={(e) => { e.stopPropagation(); void F.deleteLine(l.id); }}><Trash2 size={14} /></button>
                </div>
                <div className="cat-main">
                  <div className="cat-saldo"><small>Saldo</small><b className={sd < 0 ? "neg" : ""}>{sd < 0 && <AlertTriangle size={15} style={{ marginRight: 4, verticalAlign: -2 }} />}{brl(sd)}</b></div>
                  <div className="cat-orc"><small>Orçado</small><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></div>
                </div>
                <div className="cat-bar"><Bar budget={l.amount} s={k} /><em className={usado > l.amount ? "neg" : ""}>{pct}%</em></div>
                <div className="cat-sub"><span>Real. <b>{brl(k.realizado)}</b></span><span>A pagar <b>{brl(aPagar(k))}</b></span></div>
                {filtroCat === l.id && <span className="cat-hint">Filtrando lançamentos</span>}
              </div>
            );
          })}
          <button className="cat-new" onClick={() => void novaCategoria()}><Plus size={18} />Nova categoria</button>
        </div>
      </section>
  );
  const lancBar = (
        <div className="lan-bar">
          <button className={`schip${filtroStatus === "todos" ? " on" : ""}`} onClick={() => setFiltroStatus("todos")}>Todos</button>
          {STATUS_FIN.map((s) => (
            <button key={s.key} className={`schip${filtroStatus === s.key ? " on" : ""}`} onClick={() => setFiltroStatus(s.key)}><i style={{ background: s.color }} />{s.label}</button>
          ))}
          <span className="grow" />
          <CatPicker linhas={linhas} cor={corCat} value={filtroCat} onPick={setFiltroCat}
            trigger={(open) => (
              <button className={`chip${filtroCat ? " on" : ""}`} onClick={open}>
                {filtroCat ? <><i className="dot" style={{ background: corCat(filtroCat) }} />{catNome(filtroCat)}</> : <><Tag size={13} />Categoria</>}<ChevronDown size={13} />
              </button>
            )} />
          <button className={`chip${agrupar !== "none" ? " on" : ""}`} onClick={grpPop.open}><Layers size={13} /> {agrupar === "none" ? "Agrupar" : agrupar === "cat" ? "Por categoria" : "Por situação"} <ChevronDown size={13} /></button>
          {grpPop.anchor && (
            <Popover anchor={grpPop.anchor} onClose={grpPop.close} width={200}>
              {([["none", "Sem agrupamento"], ["cat", "Categoria"], ["status", "Situação"]] as const).map(([k, l]) => (
                <button key={k} className="opt" onClick={() => { setAgr(k); grpPop.close(); }}>{l}{agrupar === k && <Check className="ck" />}</button>
              ))}
            </Popover>
          )}
        </div>
  );
  const lancTabela = (
        <div className="ftbl-wrap">
          <table className="dbt lan" style={{ minWidth: K_LAN.reduce((a, k) => a + (cwL.w[k] ?? 0), 0) }}>
            <Cols cw={cwL} keys={K_LAN} />
            <thead>
              <tr>
                <LTh label="Data" k="date" icon={<Calendar size={13} />} st={sL} cw={cwL} />
                <LTh label="Descrição" k="description" icon={<Type size={13} />} st={sL} cw={cwL} />
                <LTh label="Categoria" k="cat" icon={<Tag size={13} />} st={sL} cw={cwL} />
                <LTh label="Valor" k="amount" icon={<Banknote size={13} />} st={sL} cw={cwL} right />
                <LTh label="Situação" k="status" icon={<CircleDot size={13} />} st={sL} cw={cwL} />
                <th />
              </tr>
            </thead>
            {agrupar === "none" ? (
              <tbody>
                {lancs.map(linhaLanc)}
                {!lancs.length && <tr><td colSpan={nCols} className="empty-row">Nenhum lançamento{filtroStatus !== "todos" || filtroCat ? " neste filtro" : " ainda"}.</td></tr>}
                <tr className="add-row">
                  <td colSpan={nCols}>
                    <div className="add-pair">
                      <button onClick={() => void novoLanc({ status: "planejado" })}><Plus size={14} /> Gasto planejado</button>
                      <button onClick={() => void novoLanc({ status: "realizado" })}><Plus size={14} /> Gasto realizado</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            ) : (
              grupos.map((g) => {
                const fechado = fechados.has(g.key);
                const sub = g.rows.reduce((a, e) => a + e.amount, 0);
                return (
                  <tbody key={g.key} className="grp">
                    <tr className="grp-head">
                      <td colSpan={nCols}>
                        <div className="grp-in">
                          <button className="grp-tg" onClick={() => setFechados((c) => { const n = new Set(c); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })}>{fechado ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button>
                          {g.label}
                          <span className="grp-h muted">{g.rows.length}</span>
                          <span style={{ flex: 1 }} />
                          <b className="gsum" style={{ paddingRight: 8 }}>{brl(sub)}</b>
                        </div>
                      </td>
                    </tr>
                    {!fechado && g.rows.map(linhaLanc)}
                    {!fechado && (
                      <tr className="add-row"><td colSpan={nCols}><button onClick={() => void novoLanc(g.prefill)}><Plus size={14} /> Novo lançamento</button></td></tr>
                    )}
                  </tbody>
                );
              })
            )}
            <tfoot>
              <tr>
                <td colSpan={2} className="muted">{lancs.length} {lancs.length === 1 ? "lançamento" : "lançamentos"}</td>
                <td className="muted" style={{ textAlign: "right" }}>Soma</td>
                <td className="sum">{brl(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
  );
  const lancSec = (
    <section className="fsec">
      <header>
        <h3>Lançamentos</h3>
        <p className="muted">Cada gasto numa categoria, do planejado até o pagamento realizado.</p>
      </header>
      {lancBar}
      {lancTabela}
    </section>
  );

  // ---- peças usadas pelas variações
  const catHead = (l: BudgetLine) => {
    const k = kLine(l.id);
    return { k, usado: soma(k), sd: l.amount - soma(k), pct: l.amount ? Math.round((soma(k) / l.amount) * 100) : soma(k) ? 100 : 0 };
  };
  const nomeInput = (l: BudgetLine, cls = "desc-in") => (
    <input className={cls} defaultValue={l.category} key={l.category} onClick={(e) => e.stopPropagation()}
      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== l.category && void F.updateLine(l.id, { category: e.target.value.trim() })}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
  // A · tabela compacta de categorias
  const catTabela = (
    <section className="fsec">
      <header className="row"><div><h3>Orçamento por categoria</h3></div><div className="fsec-tools"><CatSort st={sC} /></div></header>
      <div className="ftbl-wrap">
        <table className="dbt lan cat-tbl">
          <colgroup><col style={{ width: "27%" }} /><col style={{ width: "14%" }} /><col style={{ width: "13%" }} /><col style={{ width: "15%" }} /><col style={{ width: "13%" }} /><col /><col style={{ width: 44 }} /></colgroup>
          <thead>
            <tr>
              <th><div className="th-in"><Tag size={13} />Categoria</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}><Banknote size={13} />Orçado</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>Realizado</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>A pagar</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>Saldo</div></th>
              <th><div className="th-in">Uso</div></th>
              <th style={{ width: 44 }} />
            </tr>
          </thead>
          <tbody>
            {linhasOrd.map((l) => {
              const { k, sd, pct } = catHead(l);
              return (
                <tr key={l.id} className={filtroCat === l.id ? "pick" : ""}>
                  <td><div className="nm"><i style={{ background: corCat(l.id) }} />{nomeInput(l)}</div></td>
                  <td className="r"><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></td>
                  <td className="r pad">{brl(k.realizado)}</td>
                  <td className="r pad">{brl(aPagar(k))}{k.atrasado > 0 && <em className="late-tag">atrasado</em>}</td>
                  <td className={`r pad b${sd < 0 ? " neg" : ""}`}>{brl(sd)}</td>
                  <td><div className="uso"><Bar budget={l.amount} s={k} /><em className={pct > 100 ? "neg" : ""}>{pct}%</em></div></td>
                  <td className="c-del"><button className="row-del" title="Excluir categoria" onClick={() => void F.deleteLine(l.id)}><Trash2 size={14} /></button></td>
                </tr>
              );
            })}
            <tr className="add-row"><td colSpan={7}><button onClick={() => void novaCategoria()}><Plus size={14} /> Nova categoria</button></td></tr>
          </tbody>
          <tfoot>
            <tr>
              <td className="muted">Total</td>
              <td className="sum">{brl(t.budget)}</td><td className="sum">{brl(t.realizado)}</td><td className="sum">{brl(aPagar(t))}</td>
              <td className="sum">{brl(t.budget - soma(t))}</td><td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
  // B · lista lateral de categorias
  const catLista = (
    <div className="fcard clist">
      <h4>Categorias</h4>
      {linhasOrd.map((l) => {
        const { k, sd, pct } = catHead(l);
        return (
          <button key={l.id} className={`ci${filtroCat === l.id ? " on" : ""}`} onClick={() => setFiltroCat(filtroCat === l.id ? "" : l.id)}>
            <div className="ci-top"><i style={{ background: corCat(l.id) }} /><span>{l.category}</span><b className={sd < 0 ? "neg" : ""}>{brl(sd)}</b></div>
            <div className="ci-bar"><Bar budget={l.amount} s={k} /><em className={pct > 100 ? "neg" : ""}>{pct}%</em></div>
            <div className="ci-sub">de {brl(l.amount)}</div>
          </button>
        );
      })}
      <button className="ci-new" onClick={() => void novaCategoria()}><Plus size={14} /> Nova categoria</button>
    </div>
  );
  // C/D · abas de categoria
  const catAbas = (
    <div className="ctabs">
      <button className={`ctab${!filtroCat ? " on" : ""}`} onClick={() => setFiltroCat("")}>Todas <em>{brl(t.budget)}</em></button>
      {linhasOrd.map((l) => {
        const { pct } = catHead(l);
        return (
          <button key={l.id} className={`ctab${filtroCat === l.id ? " on" : ""}`} onClick={() => setFiltroCat(l.id)}>
            <i style={{ background: corCat(l.id) }} />{l.category}<em className={pct > 100 ? "neg" : ""}>{pct}%</em>
          </button>
        );
      })}
      <button className="ctab new" onClick={() => void novaCategoria()}><Plus size={13} /></button>
    </div>
  );
  const catDetalhe = (() => {
    const l = linhas.find((x) => x.id === filtroCat);
    if (!l) return null;
    const { k, sd, pct } = catHead(l);
    return (
      <div className="fcard cdet" style={{ ["--cc" as string]: corCat(l.id) }}>
        <div className="cdet-top">
          <i className="sw" />{nomeInput(l, "cat-name")}
          <span className="grow" />
          <div className="cdet-orc"><small>Orçado</small><Money value={l.amount} onCommit={(n) => void F.updateLine(l.id, { amount: n })} /></div>
          <button className="icon-del" title="Excluir categoria" onClick={() => void F.deleteLine(l.id)}><Trash2 size={14} /></button>
        </div>
        <div className="cat-bar"><Bar budget={l.amount} s={k} /><em className={pct > 100 ? "neg" : ""}>{pct}%</em></div>
        <div className="cdet-nums">
          {STATUS_FIN.map((x) => <div key={x.key}><small><i style={{ background: x.color }} />{x.label}</small><b>{brl(k[x.key])}</b></div>)}
          <div><small>Saldo</small><b className={sd < 0 ? "neg" : "pos"}>{brl(sd)}</b></div>
        </div>
      </div>
    );
  })();
  // D · quadro por situação
  const quadro = (
    <div className="board">
      {STATUS_FIN.map((x) => {
        const col = lancs.filter((e) => e.status === x.key);
        return (
          <div key={x.key} className="bcol">
            <div className="bcol-h"><SitPill s={x.key} /><span className="muted">{col.length}</span><span className="grow" /><b>{brl(col.reduce((a, e) => a + e.amount, 0))}</b></div>
            {col.map((e) => {
              const c = linhas.find((q) => q.id === e.line_id);
              return (
                <div key={e.id} className="bcard">
                  <div className="bcard-row">
                    <input className="desc-in" defaultValue={e.description} key={e.description} placeholder="Descrição" onBlur={(ev) => ev.target.value !== e.description && void F.updateExpense(e.id, { description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} />
                    <button className="row-del" title="Excluir" onClick={() => void F.deleteExpense(e.id)}><Trash2 size={14} /></button>
                  </div>
                  <div className="bcard-row">
                    <CatPicker linhas={linhas} cor={corCat} value={e.line_id} onPick={(id) => id && void F.updateExpense(e.id, { line_id: id })} onCreate={novaCategoria}
                      trigger={(open) => <button className="cell-btn auto" onClick={open}>{c ? <CatPill nome={c.category} cor={corCat(c.id)} /> : <span className="muted ph">Categoria</span>}</button>} />
                    <span className="grow" />
                    <div className="bdate"><DateCell value={e.date} onPick={(d) => void F.updateExpense(e.id, { date: d })} /></div>
                  </div>
                  <div className="bcard-row">
                    <SitPicker value={e.status} onPick={(s) => void F.updateExpense(e.id, { status: s })} />
                  </div>
                  <div className="bcard-row">
                    <span className="grow" />
                    <Money value={e.amount} onCommit={(n) => void F.updateExpense(e.id, { amount: n })} />
                  </div>
                </div>
              );
            })}
            <button className="bcol-add" onClick={() => void novoLanc({ status: x.key })}><Plus size={14} /> Novo</button>
          </div>
        );
      })}
    </div>
  );
  const lancSecD = (
    <section className="fsec">
      <header><h3>Lançamentos por situação</h3><p className="muted">Mude a situação de um lançamento para movê-lo entre as colunas.</p></header>
      {quadro}
    </section>
  );

  const corpo =
    v === "a" ? <><Strip budget={t.budget} s={t} hint={hintCat} />{catTabela}{lancSec}</>
    : v === "b" ? (
      <div className="lateral">
        <aside>
          <div className="fcard"><h4>Uso do orçamento</h4><Waffle budget={t.budget} s={t} /></div>
          <SumCard budget={t.budget} s={t} hint={hintCat} compact />
          {catLista}
        </aside>
        <main>{lancSec}</main>
      </div>
    )
    : v === "c" ? <><Strip budget={t.budget} s={t} hint={hintCat} />{catAbas}{catDetalhe}{lancSec}</>
    : v === "d" ? <><Strip budget={t.budget} s={t} hint={hintCat} />{catAbas}{lancSecD}</>
    : <><Hero budget={t.budget} s={t} hint={hintCat} />{catsAtual}{lancSec}</>;

  return (
    <div className="fin">
      <div className="vsw">
        <span>Variação da página</span>
        {([["atual", "Atual"], ["a", "A · Compacta"], ["b", "B · Lateral"], ["c", "C · Foco na categoria"], ["d", "D · Quadro"]] as const).map(([k, l]) => (
          <button key={k} className={v === k ? "on" : ""} onClick={() => trocaV(k)}>{l}</button>
        ))}
      </div>
      <div className="ftabs">
        {ativos.map((p) => (
          <button key={p.id} className={projeto.id === p.id ? "on" : ""} onClick={() => { irProjeto(p.id); setFiltroCat(""); setFiltroStatus("todos"); }}>
            <i style={{ background: p.color }} />{p.name}
          </button>
        ))}
        <button className="more" onClick={onManageProjects}><Plus size={13} /> Projetos</button>
        {exemplo}
      </div>
      {corpo}
      <Legend />
    </div>
  );
}

function CatSort({ st }: { st: ReturnType<typeof useSort<"nome" | "budget" | "usado" | "saldo">> }) {
  const pop = usePop();
  const L = { nome: "Nome", budget: "Orçado", usado: "% usado", saldo: "Saldo" } as const;
  return (
    <>
      <button className="chip" onClick={pop.open}>{st.s.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />} {L[st.s.k]}</button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={190}>
          <div className="sm-h">Ordenar por</div>
          {(Object.keys(L) as (keyof typeof L)[]).map((k) => (
            <button key={k} className="opt" onClick={() => { st.toggle(k); pop.close(); }}>{L[k]}{st.s.k === k && <Check className="ck" />}</button>
          ))}
        </Popover>
      )}
    </>
  );
}

function Lanc({ e, cats, cor, onCreate, onChange, onDelete }: { e: Expense; cats: BudgetLine[]; cor: (id: string) => string; onCreate: (nome: string) => Promise<string | null>; onChange: (p: Partial<Expense>) => void; onDelete: () => void }) {
  const cat = cats.find((c) => c.id === e.line_id);
  return (
    <tr>
      <td><DateCell value={e.date} onPick={(d) => onChange({ date: d })} /></td>
      <td><input className="desc-in" defaultValue={e.description} key={e.description} placeholder="Descrição" onBlur={(ev) => ev.target.value !== e.description && onChange({ description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td>
        <CatPicker linhas={cats} cor={cor} value={e.line_id} onPick={(id) => id && onChange({ line_id: id })} onCreate={onCreate}
          trigger={(open) => <button className="cell-btn" onClick={open}>{cat ? <CatPill nome={cat.category} cor={cor(cat.id)} /> : <span className="muted ph">Vazio</span>}</button>} />
      </td>
      <td className="r"><Money className="money-in" value={e.amount} onCommit={(n) => onChange({ amount: n })} /></td>
      <td><SitPicker value={e.status} onPick={(s) => onChange({ status: s })} /></td>
      <td className="c-del"><button className="row-del" title="Excluir lançamento" onClick={onDelete}><Trash2 size={14} /></button></td>
    </tr>
  );
}

function Legend() {
  return (
    <div className="flegend">
      <span className="muted">Valores em reais. “A pagar” soma planejado, enviado para pagamento e atrasado.</span>
    </div>
  );
}
