import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowLeftRight, ArrowUp, Banknote, Calendar, Check, ChevronDown, ChevronRight, CircleDot, Download, FileText, Flag, History, Layers, Pencil, Plus, Tag, Trash2, Type, Users, X } from "lucide-react";
import { ColResize, useColWidths, type ColWidths } from "../components/colresize";
import { Avatar, DateMenu, Popover, displayName, usePop, whoColWidth } from "../components/ui";
import { useWorkspace } from "../lib/store";
import { exercicioDe, useExercicios } from "../lib/exercicios";
import { STATUS_FIN, URGENCIAS, aPagar, brl, parseMoney, somaVazia, useFinance, type Soma } from "../lib/finance";
import { fmtShort, toISO, todayT } from "../lib/dates";
import { MARCA_EXEMPLO } from "../lib/exemplos";
import { JANELA_PRAZO, csvCategorias, csvLancamentos, diasAte, pdfRelatorio, prazoCritico, textoPrazo } from "../lib/financeExport";
import { OrcamentoDialog, type Pedido } from "./BudgetChanges";
import type { BudgetLine, Expense, ExpenseStatus, Urgency } from "../lib/types";
import "./finance.css";

const COR = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.color])) as Record<ExpenseStatus, string>;
const ROT = Object.fromEntries(STATUS_FIN.map((s) => [s.key, s.label])) as Record<ExpenseStatus, string>;
const ORDEM = (s: ExpenseStatus) => STATUS_FIN.findIndex((x) => x.key === s);
const soma = (s: Soma) => s.planejado + s.realizado;
const areaInfo = (a: string) => (a === "mobilidade" ? "Mobilidade Urbana" : "Meio Ambiente");
const slugNome = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "projeto";
const CAT_COLORS = ["#2563b0", "#e0a213", "#1c8846", "#8a5cc2", "#d1495b", "#0f9fb0", "#a8702a", "#5b6b7f"];

// ------------------------------------------------------------------ ordenação
type Dir = 1 | -1;
/** Clique: crescente, depois decrescente, depois volta à ordem original (k = null). */
function useSort<K extends string>(k: K | null, dir: Dir = 1) {
  const [s, set] = useState<{ k: K | null; dir: Dir }>({ k, dir });
  const toggle = (nk: K) => set((c) => (c.k !== nk ? { k: nk, dir: 1 } : c.dir === 1 ? { k: nk, dir: -1 } : { k: null, dir: 1 }));
  return { s, toggle };
}
function ordenar<T>(rows: T[], get: (r: T) => string | number, dir: Dir, ativo = true) {
  if (!ativo) return [...rows];
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
    return c * dir;
  });
}
const Cols = ({ cw, keys }: { cw: ColWidths; keys: string[] }) => <colgroup>{keys.map((k) => <col key={k} style={{ width: cw.w[k] }} />)}</colgroup>;
const larguras = (keys: string[], ws: number[]) => Object.fromEntries(keys.map((k, i) => [k, ws[i]!]));
const K_LAN = ["who", "urg", "date", "description", "cat", "amount", "status", "obs", "x"];
const D_LAN = larguras(K_LAN, [76, 100, 100, 200, 150, 120, 170, 200, 40]);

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
    <div className={`fbar${over ? " over" : ""}`} title={`Executado: ${brl(s.realizado)}\nPlanejado: ${brl(s.planejado)}\nOrçado: ${brl(budget)}`}>
      {[[s.realizado, COR.realizado], [s.planejado, COR.planejado]].map(([v, c], i) => <i key={i} style={{ width: `${((v as number) / base) * 100}%`, background: c as string }} />)}
    </div>
  );
}

function linhasResumo(budget: number, s: Soma) {
  const livre = budget - soma(s);
  return [
    { label: "Executado", v: s.realizado, c: COR.realizado, tone: undefined as string | undefined },
    { label: "Planejado", v: s.planejado, c: COR.planejado, tone: undefined },
    { label: "Não executado", v: livre, c: "#d5dbe3", tone: livre < 0 ? "neg" : undefined },
  ];
}

/** Faixa única: total e barra empilhada; cada valor fica logo abaixo do seu trecho, na cor dele. */
function Strip({ budget, s, hint }: { budget: number; s: Soma; hint?: string }) {
  const base = Math.max(budget, soma(s), 1);
  const pct = budget ? Math.round((soma(s) / budget) * 100) : 0;
  const itens = linhasResumo(budget, s).filter((i) => i.v > 0);
  // Cada rótulo nasce no início do seu trecho; só se desloca para o lado se passar da borda direita ou encostar no vizinho.
  const legRef = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState<number[] | null>(null);
  const chave = itens.map((i) => `${i.label}:${i.v}`).join("|") + `|${base}`;
  useLayoutEffect(() => {
    const el = legRef.current;
    if (!el) return;
    const calc = () => {
      const W = el.clientWidth;
      const ws = Array.from(el.querySelectorAll<HTMLElement>(".sl")).map((n) => n.offsetWidth);
      let acc = 0;
      const x = itens.map((i) => { const v = (acc / base) * W; acc += Math.max(i.v, 0); return v; });
      const GAP = 14;
      for (let k = 1; k < x.length; k++) x[k] = Math.max(x[k]!, x[k - 1]! + ws[k - 1]! + GAP); // não sobrepor o anterior
      for (let k = x.length - 1; k >= 0; k--) {
        const lim = k === x.length - 1 ? W : x[k + 1]! - GAP;
        x[k] = Math.max(0, Math.min(x[k]!, lim - ws[k]!)); // não passar da borda nem do próximo
      }
      setPx(x);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps
  const TXT: Record<string, string> = { "#d5dbe3": "#7b8794" };
  const cor = (c: string) => TXT[c] ?? `color-mix(in srgb, ${c} 82%, #000)`;
  return (
    <div className="fcard strip">
      <div className="strip-top">
        <div><small>Orçamento{hint ? ` · ${hint}` : ""}</small><b>{brl(budget)}</b></div>
        <div className="strip-pct"><b className={pct > 100 ? "neg" : ""}>{budget ? `${pct}%` : "—"}</b><small>comprometido</small></div>
      </div>
      <div className="strip-bar">
        {itens.map((i) => <u key={i.label} title={`${i.label}: ${brl(i.v)}`} style={{ width: `${(Math.max(i.v, 0) / base) * 100}%`, background: i.c }} />)}
      </div>
      <div className="strip-leg" ref={legRef}>
        {itens.map((i, k) => (
          <div key={i.label} className="sl" style={{ left: px ? px[k] : `${(itens.slice(0, k).reduce((t, y) => t + Math.max(y.v, 0), 0) / base) * 100}%`, visibility: px ? "visible" : "hidden", ["--c" as string]: i.c, color: cor(i.c) }}>
            <span>{i.label}</span>
            <b>{brl(i.v)}</b>
            <em>{budget ? `${Math.round((i.v / budget) * 100)}%` : "—"}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function DateCell({ value, onPick, tone }: { value: string | null; onPick: (d: string | null) => void; tone?: "venc" | "prox" }) {
  const pop = usePop();
  return (
    <>
      <button className={`cell-btn${tone ? ` prazo ${tone}` : ""}`} onClick={pop.open}>{value ? fmtShort(value) : <span className="muted ph">Vazio</span>}</button>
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

function UrgPill({ u }: { u: Urgency }) {
  const x = URGENCIAS.find((q) => q.key === u)!;
  return <span className="upill" style={{ ["--c" as string]: x.color }}><Flag size={11} />{x.label}</span>;
}

function UrgPicker({ value, onPick }: { value: Urgency | null; onPick: (u: Urgency | null) => void }) {
  const pop = usePop();
  return (
    <>
      <button className="cell-btn" onClick={pop.open}>{value ? <UrgPill u={value} /> : <span className="muted ph">Vazio</span>}</button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={210}>
          <div className="sit-menu">
            <div className="sm-h">Urgência</div>
            {[...URGENCIAS].reverse().map((x) => (
              <button key={x.key} className="opt" onClick={() => { onPick(x.key); pop.close(); }}>
                <UrgPill u={x.key} />{value === x.key && <Check className="ck" />}
              </button>
            ))}
            <button className="opt muted" onClick={() => { onPick(null); pop.close(); }}>Sem urgência</button>
          </div>
        </Popover>
      )}
    </>
  );
}

/** Responsáveis: várias pessoas por lançamento. O menu fica aberto para marcar mais de uma. */
function WhoPicker({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { profiles, profileById } = useWorkspace();
  const pop = usePop();
  const [q, setQ] = useState("");
  const pessoas = ids.map((id) => profileById.get(id)).filter(Boolean);
  const lista = profiles
    .filter((p) => p.active && (displayName(p) + " " + p.email).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR"));
  const alterna = (id: string) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <>
      <button className="cell-btn" onClick={(e) => { setQ(""); pop.open(e); }} title={pessoas.map((p) => displayName(p)).join(", ")}>
        {pessoas.length === 0 ? <span className="muted ph">Vazio</span> : (
          <span className="who">
            <span className="stack">{pessoas.slice(0, 4).map((p) => <Avatar key={p!.id} p={p} size={24} />)}{pessoas.length > 4 && <span className="av more-n">+{pessoas.length - 4}</span>}</span>
          </span>
        )}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={270}>
          <div className="cat-menu">
            <div className="sm-h">Responsáveis</div>
            <input className="cm-search" autoFocus placeholder="Buscar pessoa…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="cm-list">
              {lista.map((p) => (
                <button key={p.id} className="opt" onClick={() => alterna(p.id)}>
                  <Avatar p={p} size={22} /><span>{displayName(p)}</span>{ids.includes(p.id) && <Check className="ck" />}
                </button>
              ))}
              {!lista.length && <div className="muted" style={{ padding: 8 }}>Ninguém encontrado. A pessoa precisa entrar uma vez com a conta da FNP.</div>}
            </div>
            {ids.length > 0 && <button className="opt muted" onClick={() => onChange([])}>Limpar responsáveis</button>}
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
type LK = "date" | "description" | "cat" | "who" | "amount" | "status" | "urg" | "obs";

function LTh({ label, k, icon, st, cw, right, iconOnly }: { label: string; k: LK; icon: React.ReactNode; st: ReturnType<typeof useSort<LK>>; cw: ColWidths; right?: boolean; iconOnly?: boolean }) {
  const on = st.s.k === k;
  return (
    <th onClick={() => st.toggle(k)} title={iconOnly ? label : undefined}>
      <div className="th-in" style={right ? { justifyContent: "flex-end" } : undefined}>
        {icon}{!iconOnly && <span>{label}</span>}{on && <span className="srt">{st.s.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}</span>}
      </div>
      <ColResize k={k} cw={cw} />
    </th>
  );
}

export function FinanceView({ onManageProjects, toast }: { onManageProjects: () => void; toast: (m: string) => void }) {
  const { projects, area, profileById } = useWorkspace();
  const [qs, setQs] = useSearchParams();
  const EX = useExercicios();
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [orc, setOrc] = useState<{ aba: "alterar" | "historico"; pedido: Pedido; filtro: string | null } | null>(null);
  const abrirAjuste = (pedido: Pedido) => setOrc({ aba: "alterar", pedido, filtro: null });
  const abrirHist = (filtro: string | null) => setOrc({ aba: "historico", pedido: { modo: "ajuste" }, filtro });
  const [arrasto, setArrasto] = useState<{ id: string; sobre: string | null } | null>(null);
  const ativos = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const F = useFinance(ativos, toast);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | ExpenseStatus>("todos");
  const [filtroCat, setFiltroCat] = useState<string>("");
  const [agrupar, setAgrupar] = useState<Agrupar>(() => { try { const v = localStorage.getItem("f.fgroup"); return v === "cat" || v === "status" ? v : "none"; } catch { return "none"; } });
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const grpPop = usePop();
  const projeto = ativos.find((p) => p.id === qs.get("p")) ?? ativos[0] ?? null;
  const sC = useSort<"nome" | "budget" | "usado" | "saldo">("nome");
  const sL0 = useSort<LK>(null);
  const [novos, setNovos] = useState<Set<string>>(new Set());
  const [soPrazo, setSoPrazo] = useState(false);
  const alvo = qs.get("l");
  const feito = useRef<string | null>(null);
  useEffect(() => {
    if (!alvo || F.loading || feito.current === alvo || !F.expenses.some((e) => e.id === alvo)) return;
    feito.current = alvo;
    setFiltroStatus("todos"); setFiltroCat(""); setSoPrazo(false); setFechados(new Set());
    setTimeout(() => {
      const tr = document.querySelector<HTMLElement>(`tr[data-lid="${alvo}"]`);
      if (!tr) return;
      tr.scrollIntoView({ block: "center", behavior: "smooth" });
      tr.classList.add("flash");
      setTimeout(() => tr.classList.remove("flash"), 2200);
    }, 120);
  }, [alvo, F.loading, F.expenses]);
  const [alertaAberto, setAlertaAberto] = useState(false);
  const sL = { ...sL0, toggle: (k: LK) => { setNovos(new Set()); sL0.toggle(k); } };
  const expPop = usePop();
  const cwL = useColWidths("f.cw.fin.lan2", D_LAN);

  if (F.loading) return <div className="skeleton">{Array.from({ length: 4 }, (_, i) => <div key={i} />)}</div>;

  const exemplo = (
    <>
      {F.expenses.some((e) => e.notes === MARCA_EXEMPLO)
        ? <button className="more" onClick={() => { if (confirm("Remover os lançamentos e categorias de exemplo? O que você cadastrou não é afetado.")) void F.clearExamples(); }}>Remover exemplos</button>
        : null}
    </>
  );

  // ---------------------------------------------------------------- projetos específicos
  if (!projeto) {
    return (
      <div className="fin">
        <div className="ftabs"><button className="ftab-add" onClick={onManageProjects}><Plus size={13} /> Criar projeto</button></div>
        <div className="empty">Nenhum projeto ainda. Crie projetos para controlar as finanças de cada um.</div>
      </div>
    );
  }
  const exs = EX.of(projeto.id);
  const projLinhas = F.lines.filter((l) => l.project_id === projeto.id);
  const alvoExp = alvo ? F.expenses.find((e) => e.id === alvo) : null;
  const alvoLinha = alvoExp ? projLinhas.find((l) => l.id === alvoExp.line_id) : null;
  const ex = exs.find((x) => x.id === (qs.get("e") ?? (alvoLinha ? exercicioDe(alvoLinha, exs) : null))) ?? exs[0] ?? null;
  const linhas = ex ? projLinhas.filter((l) => exercicioDe(l, exs) === ex.id) : projLinhas;
  const idsLinhas = new Set(linhas.map((l) => l.id));
  const expsEx = F.expenses.filter((e) => e.project_id === projeto.id && idsLinhas.has(e.line_id));
  const t = expsEx.reduce((a, e) => { a[e.status] += e.amount; return a; }, { budget: linhas.reduce((a, l) => a + l.amount, 0), ...somaVazia() });
  const irExercicio = (id: string | null) => { const n = new URLSearchParams(qs); n.set("p", projeto.id); if (id) n.set("e", id); else n.delete("e"); n.delete("l"); setQs(n, { replace: true }); };
  const novoExercicio = async () => {
    const nome = exs.length ? `Ano ${exs.length + 1}` : "Ano 1";
    const row = await EX.add(projeto.id, nome);
    if (!row) return;
    if (!exs.length) for (const l of projLinhas) void F.updateLine(l.id, { exercise_id: row.id });
    irExercicio(row.id);
    if (exs.length) setRenomeando(row.id);
  };
  const excluirExercicio = (e: { id: string; name: string }) => {
    if (linhas.length || F.lines.some((l) => l.exercise_id === e.id)) { toast("Este exercício tem categorias. Remova ou mova as categorias antes de excluí-lo."); return; }
    if (!confirm(`Excluir o exercício “${e.name}”?`)) return;
    void EX.remove(e.id);
    irExercicio(null);
  };
  const corCat = (id: string) => CAT_COLORS[Math.max(0, linhas.findIndex((l) => l.id === id)) % CAT_COLORS.length]!;
  const kLine = (id: string) => F.totals.byLine.get(id) ?? somaVazia();
  const linhasOrd = ordenar(linhas, (l) => {
    const k = kLine(l.id);
    return sC.s.k === "nome" ? l.category : sC.s.k === "budget" ? l.amount : sC.s.k === "usado" ? (l.amount ? soma(k) / l.amount : soma(k) ? 9e9 : 0) : l.amount - soma(k);
  }, sC.s.dir);
  const catNome = (id: string) => linhas.find((l) => l.id === id)?.category ?? "";
  const hoje = toISO(todayT());
  const urgRank = (u: Urgency | null) => URGENCIAS.find((x) => x.key === u)?.rank ?? 0;
  const quem = (e: Expense) => e.assignee_ids.map((id) => displayName(profileById.get(id))).join(", ");
  const ordenados = ordenar(
    expsEx.filter((e) => (filtroStatus === "todos" || e.status === filtroStatus) && (!filtroCat || e.line_id === filtroCat) && (!soPrazo || prazoCritico(e, hoje))),
    (e) => (sL.s.k === "date" ? e.date ?? "9999" : sL.s.k === "description" ? e.description : sL.s.k === "cat" ? catNome(e.line_id) : sL.s.k === "who" ? quem(e) || "\uffff" : sL.s.k === "amount" ? e.amount : sL.s.k === "urg" ? urgRank(e.urgency) : sL.s.k === "obs" ? e.remarks : ORDEM(e.status)),
    sL.s.dir,
    sL.s.k !== null,
  );
  // lançamento recém-criado fica no fim da lista até você ordenar de novo
  const lancs = [...ordenados.filter((e) => !novos.has(e.id)), ...ordenados.filter((e) => novos.has(e.id))];
  const alertas = expsEx.filter((e) => prazoCritico(e, hoje)).sort((a, b) => (a.date! < b.date! ? -1 : 1));
  const novaCategoria = async (nome = "Nova categoria") => (await F.addLine(projeto.id, nome, 0, ex?.id ?? null))?.id ?? null;
  const novoLanc = async (over: Partial<Expense> = {}) => {
    const l = linhas.find((x) => x.id === (over.line_id ?? filtroCat)) ?? linhas[0];
    if (!l) { toast("Crie primeiro uma categoria de orçamento."); return; }
    const r = await F.addExpense({ project_id: projeto.id, line_id: l.id, description: "", amount: 0, date: hoje, status: "planejado", assignee_ids: [], urgency: null, remarks: "", ...over });
    if (r) setNovos((c) => new Set(c).add(r.id));
  };
  const setAgr = (v: Agrupar) => { setAgrupar(v); try { localStorage.setItem("f.fgroup", v); } catch { /* ignora */ } };
  const grupos: { key: string; label: React.ReactNode; rows: Expense[]; prefill: Partial<Expense> }[] =
    agrupar === "cat"
      ? linhasOrd.map((l) => ({ key: l.id, label: <CatPill nome={l.category} cor={corCat(l.id)} />, rows: lancs.filter((e) => e.line_id === l.id), prefill: { line_id: l.id } })).filter((g) => g.rows.length || (!filtroCat && filtroStatus === "todos"))
      : agrupar === "status"
        ? STATUS_FIN.map((x) => ({ key: x.key, label: <SitPill s={x.key} />, rows: lancs.filter((e) => e.status === x.key), prefill: { status: x.key } as Partial<Expense> })).filter((g) => g.rows.length || (!filtroCat && filtroStatus === "todos"))
        : [];
  const nCols = K_LAN.length;
  const whoW = whoColWidth(Math.max(0, ...lancs.map((e) => e.assignee_ids.length)));
  const total = lancs.reduce((a, e) => a + e.amount, 0);
  const linhaLanc = (e: Expense) => (
    <Lanc key={e.id} e={e} hoje={hoje} cats={linhas} cor={corCat} onCreate={novaCategoria} onChange={(p) => void F.updateExpense(e.id, p)} onDelete={() => void F.deleteExpense(e.id)} />
  );


  const hintCat = `${linhas.length} ${linhas.length === 1 ? "categoria" : "categorias"}`;

  const lancBar = (
        <div className="lan-bar">
          <button className={`schip${filtroStatus === "todos" ? " on" : ""}`} onClick={() => setFiltroStatus("todos")}>Todos</button>
          {STATUS_FIN.map((s) => (
            <button key={s.key} className={`schip${filtroStatus === s.key ? " on" : ""}`} onClick={() => setFiltroStatus(s.key)}><i style={{ background: s.color }} />{s.label}</button>
          ))}
          <span className="grow" />
          {alertas.length > 0 && <button className={`chip warn${soPrazo ? " on" : ""}`} onClick={() => setSoPrazo((v) => !v)}><AlertTriangle size={13} />Prazos próximos ({alertas.length})</button>}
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
          <table className="dbt lan who-first" style={{ minWidth: K_LAN.reduce((a, k) => a + (k === "who" ? whoW : cwL.w[k] ?? 0), 0) }}>
            <Cols cw={{ ...cwL, w: { ...cwL.w, who: whoW } }} keys={K_LAN} />
            <thead>
              <tr>
                <LTh label="Responsável" k="who" icon={<Users size={13} />} st={sL} cw={cwL} iconOnly />
                <LTh label="Urgência" k="urg" icon={<Flag size={13} />} st={sL} cw={cwL} />
                <LTh label="Prazo" k="date" icon={<Calendar size={13} />} st={sL} cw={cwL} />
                <LTh label="Descrição" k="description" icon={<Type size={13} />} st={sL} cw={cwL} />
                <LTh label="Categoria" k="cat" icon={<Tag size={13} />} st={sL} cw={cwL} />
                <LTh label="Valor" k="amount" icon={<Banknote size={13} />} st={sL} cw={cwL} right />
                <LTh label="Situação" k="status" icon={<CircleDot size={13} />} st={sL} cw={cwL} />
                <LTh label="Observações" k="obs" icon={<FileText size={13} />} st={sL} cw={cwL} />
                <th />
              </tr>
            </thead>
            {agrupar === "none" || !grupos.length ? (
              <tbody>
                {lancs.map(linhaLanc)}
                {!lancs.length && <tr><td colSpan={nCols} className="empty-row">Nenhum lançamento{filtroStatus !== "todos" || filtroCat ? " neste filtro" : " ainda"}.</td></tr>}
                <tr className="add-row">
                  <td colSpan={nCols}>
                    <div className="add-pair">
                      <button onClick={() => void novoLanc({ status: "planejado" })}><Plus size={14} /> Gasto planejado</button>
                      <button onClick={() => void novoLanc({ status: "realizado" })}><Plus size={14} /> Gasto executado</button>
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
                <td colSpan={4} className="muted">{lancs.length} {lancs.length === 1 ? "lançamento" : "lançamentos"}</td>
                <td className="muted" style={{ textAlign: "right" }}>Soma</td>
                <td className="sum">{brl(total)}</td>
                <td colSpan={3} />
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
    <section className="fsec panel">
      <header className="row"><div><h3>Orçamento por categoria</h3></div><div className="fsec-tools">
          <button className="tool" onClick={() => abrirHist(null)} title="Ver todas as mudanças de orçamento"><History size={14} />Histórico</button>
          <button className="tool" disabled={!linhas.length} onClick={() => abrirAjuste({ modo: "ajuste" })} title="Aumentar, reduzir ou transferir orçamento"><ArrowLeftRight size={14} />Alterar orçamento</button>
          <CatSort st={sC} />
        </div></header>
      <div className="ftbl-wrap">
        <table className="dbt lan cat-tbl">
          <colgroup><col style={{ width: "27%" }} /><col style={{ width: "14%" }} /><col style={{ width: "13%" }} /><col style={{ width: "15%" }} /><col style={{ width: "13%" }} /><col /><col style={{ width: 44 }} /></colgroup>
          <thead>
            <tr>
              <th><div className="th-in"><Tag size={13} />Categoria</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}><Banknote size={13} />Orçado</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>Executado</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>Planejado</div></th>
              <th><div className="th-in" style={{ justifyContent: "flex-end" }}>Saldo</div></th>
              <th><div className="th-in">Uso</div></th>
              <th style={{ width: 44 }} />
            </tr>
          </thead>
          <tbody>
            {linhasOrd.map((l) => {
              const { k, sd, pct, usado } = catHead(l);
              return (
                <tr key={l.id} className={`${filtroCat === l.id ? "pick" : ""}${usado > l.amount ? " over" : ""}`}>
                  <td><div className="nm"><i style={{ background: corCat(l.id) }} />{nomeInput(l)}{F.changes.some((c) => c.line_id === l.id) && <button className="cat-hist" title="Ver histórico do orçamento desta categoria" onClick={() => abrirHist(l.id)}><History size={13} /></button>}</div></td>
                  <td className="r"><Money value={l.amount} onCommit={(n) => {
                    // categoria nova, ainda sem orçamento: é o valor inicial, sem registro
                    if (l.amount === 0 && !F.changes.some((c) => c.line_id === l.id)) void F.updateLine(l.id, { amount: n });
                    else abrirAjuste({ modo: "ajuste", linha: l.id, sinal: n >= l.amount ? 1 : -1, valor: Math.abs(Math.round((n - l.amount) * 100) / 100) });
                  }} /></td>
                  <td className="r pad">{brl(k.realizado)}</td>
                  <td className="r pad">{brl(aPagar(k))}</td>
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
  return (
    <div className="fin">
      <div className="ftabs">
        <h2 className="fproj"><i style={{ background: projeto.color }} />{projeto.name}</h2>
        <span className="grow" />
        <button className="more export" onClick={expPop.open}><Download size={14} />Exportar</button>
        {expPop.anchor && (
          <Popover anchor={expPop.anchor} onClose={expPop.close} width={260}>
            <div className="sit-menu">
              <div className="sm-h">Exportar — {projeto.name}{ex ? ` · ${ex.name}` : ""}</div>
              <button className="opt" onClick={() => { expPop.close(); void pdfRelatorio({ projeto: ex ? { ...projeto, name: `${projeto.name} — ${ex.name}` } : projeto, lines: linhas, expenses: expsEx, pessoas: profileById }, F.totals.byLine, areaInfo(area), hoje).catch(() => toast("Não foi possível gerar o PDF.")); }}><FileText size={15} /> Relatório em PDF</button>
              <button className="opt" onClick={() => { expPop.close(); csvLancamentos([projeto], linhas, expsEx, profileById, slugNome(ex ? `${projeto.name}-${ex.name}` : projeto.name)); }}><Download size={15} /> Lançamentos (CSV)</button>
              <button className="opt" onClick={() => { expPop.close(); csvCategorias([projeto], linhas, F.totals.byLine, slugNome(ex ? `${projeto.name}-${ex.name}` : projeto.name)); }}><Download size={15} /> Categorias (CSV)</button>
              <hr />
              <button className="opt" onClick={() => { expPop.close(); csvLancamentos(ativos, F.lines, F.expenses, profileById, "todos-os-projetos"); }}><Download size={15} /> Lançamentos de todos os projetos (CSV)</button>
              <button className="opt" onClick={() => { expPop.close(); csvCategorias(ativos, F.lines, F.totals.byLine, "todos-os-projetos"); }}><Download size={15} /> Categorias de todos os projetos (CSV)</button>
            </div>
          </Popover>
        )}
        {!exs.length && <button className="more" onClick={() => void novoExercicio()}><Plus size={13} /> Novo exercício</button>}
        {exemplo}
      </div>
      {exs.length > 0 && <div className="extabs" role="tablist" aria-label="Exercícios">
        {exs.map((e) => {
          const on = ex?.id === e.id;
          return renomeando === e.id ? (
            <input key={e.id} className="ex-in" autoFocus defaultValue={e.name} maxLength={40}
              onFocus={(ev) => ev.currentTarget.select()}
              onBlur={(ev) => { const v = ev.currentTarget.value.trim(); if (v && v !== e.name) void EX.rename(e.id, v); setRenomeando(null); }}
              onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); if (ev.key === "Escape") { ev.currentTarget.value = e.name; ev.currentTarget.blur(); } }} />
          ) : (
            <span key={e.id} className={`extab${on ? " on" : ""}${arrasto?.sobre === e.id ? " drop" : ""}`} draggable
              onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", e.id); setArrasto({ id: e.id, sobre: null }); }}
              onDragOver={(ev) => { if (!arrasto) return; ev.preventDefault(); if (arrasto.sobre !== e.id) setArrasto({ ...arrasto, sobre: e.id }); }}
              onDrop={(ev) => { ev.preventDefault(); if (arrasto) void EX.move(arrasto.id, e.id); setArrasto(null); }}
              onDragEnd={() => setArrasto(null)} style={{ ["--tc" as string]: projeto.color }}>
              <button role="tab" aria-selected={on} onClick={() => irExercicio(e.id)} onDoubleClick={() => setRenomeando(e.id)} title="Arraste para reordenar · duplo clique para renomear">{e.name}</button>
              {on && <>
                <button className="ex-ic" onClick={() => setRenomeando(e.id)} title="Renomear" aria-label="Renomear exercício"><Pencil size={12} /></button>
                <button className="ex-ic" onClick={() => excluirExercicio(e)} title="Excluir exercício" aria-label="Excluir exercício"><X size={13} /></button>
              </>}
            </span>
          );
        })}
        {arrasto && <span className="ex-end" onDragOver={(ev) => { ev.preventDefault(); }} onDrop={(ev) => { ev.preventDefault(); void EX.move(arrasto.id, null); setArrasto(null); }}>Soltar aqui para mover ao fim</span>}
        <button className="ex-add" onClick={() => void novoExercicio()}><Plus size={13} /> Novo exercício</button>
      </div>}
      {alertas.length > 0 && (
        <div className="falert" role="status">
          <div className="falert-h">
            <AlertTriangle size={14} />
            <span>{alertas.length} {alertas.length === 1 ? "lançamento com prazo próximo ou vencido" : "lançamentos com prazo próximo ou vencido"}</span>
            <button className="falert-a" onClick={() => setAlertaAberto((v) => !v)}>{alertaAberto ? "Ocultar" : "Detalhes"}</button>
            <button className="falert-a" onClick={() => setSoPrazo((v) => !v)}>{soPrazo ? "Mostrar todos" : "Filtrar na tabela"}</button>
          </div>
          {alertaAberto && (
            <ul>
              {alertas.map((e) => {
                const d = diasAte(e.date!, hoje);
                return (
                  <li key={e.id} className={d < 0 ? "venc" : ""}>
                    <span className="fa-d">{textoPrazo(d)}</span>
                    <span className="fa-t">{e.description || "(sem descrição)"}</span>
                    <span className="muted">{catNome(e.line_id)}</span>
                    <span className="fa-s">{ROT[e.status]}</span>
                    <b>{brl(e.amount)}</b>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <Strip budget={t.budget} s={t} hint={hintCat} />
      {catTabela}
      {lancSec}
      <Legend />
      {orc && <OrcamentoDialog key={orc.aba + (orc.filtro ?? "")} aba={orc.aba} contexto={`${projeto.name}${ex ? ` · ${ex.name}` : ""}`} linhas={linhas} inicial={orc.pedido} changes={F.changes} profileById={profileById} filtro={orc.filtro} corCat={corCat} onClose={() => setOrc(null)} onAjuste={F.ajustarOrcamento} onTransfer={F.transferirOrcamento} />}
    </div>
  );
}

function CatSort({ st }: { st: ReturnType<typeof useSort<"nome" | "budget" | "usado" | "saldo">> }) {
  const pop = usePop();
  const L = { nome: "Nome", budget: "Orçado", usado: "% usado", saldo: "Saldo" } as const;
  return (
    <>
      <button className="chip" onClick={pop.open}>{st.s.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />} {st.s.k ? L[st.s.k] : "Ordem original"}</button>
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

function Lanc({ e, hoje, cats, cor, onCreate, onChange, onDelete }: { e: Expense; hoje: string; cats: BudgetLine[]; cor: (id: string) => string; onCreate: (nome: string) => Promise<string | null>; onChange: (p: Partial<Expense>) => void; onDelete: () => void }) {
  const cat = cats.find((c) => c.id === e.line_id);
  const d = e.date && e.status !== "realizado" ? diasAte(e.date, hoje) : null;
  const tone = d === null ? undefined : d < 0 ? "venc" : d <= JANELA_PRAZO ? "prox" : undefined;
  return (
    <tr data-lid={e.id}>
      <td><WhoPicker ids={e.assignee_ids} onChange={(ids) => onChange({ assignee_ids: ids })} /></td>
      <td><UrgPicker value={e.urgency} onPick={(u) => onChange({ urgency: u })} /></td>
      <td><DateCell value={e.date} tone={tone} onPick={(x) => onChange({ date: x })} /></td>
      <td><input className="desc-in" defaultValue={e.description} key={e.description} onBlur={(ev) => ev.target.value !== e.description && onChange({ description: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td>
        <CatPicker linhas={cats} cor={cor} value={e.line_id} onPick={(id) => id && onChange({ line_id: id })} onCreate={onCreate}
          trigger={(open) => <button className="cell-btn" onClick={open}>{cat ? <CatPill nome={cat.category} cor={cor(cat.id)} /> : <span className="muted ph">Vazio</span>}</button>} />
      </td>
      <td className="r"><Money className="money-in" value={e.amount} onCommit={(n) => onChange({ amount: n })} /></td>
      <td><SitPicker value={e.status} onPick={(st) => onChange({ status: st })} /></td>
      <td><input className="desc-in obs-in" defaultValue={e.remarks} key={e.remarks} onBlur={(ev) => ev.target.value !== e.remarks && onChange({ remarks: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} /></td>
      <td className="c-del"><button className="row-del" title="Excluir lançamento" onClick={onDelete}><Trash2 size={14} /></button></td>
    </tr>
  );
}

function Legend() {
  return (
    <div className="flegend">
      <span className="muted">Valores em reais. “Planejado” é o que está previsto e ainda não foi executado.</span>
    </div>
  );
}
