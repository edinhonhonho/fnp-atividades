import { useEffect, useMemo, useRef, useState } from "react";
import { type LucideIcon, ArrowLeftRight, ArrowRight, Calendar, ChevronsRight, History, Minus, Plus, StickyNote, Wallet } from "lucide-react";
import { Select } from "../components/Select";
import { FilterDay, Avatar, displayName } from "../components/ui";
import { brl, parseMoney } from "../lib/finance";
import { fmtFull, toISO, todayT } from "../lib/dates";
import type { BudgetChange, BudgetLine, Profile } from "../lib/types";
import "./budgetchanges.css";

export interface Pedido { modo: "ajuste" | "transferencia"; linha?: string; sinal?: 1 | -1; valor?: number }
type Tipo = "aumento" | "reducao" | "transferencia";

/** Painel lateral único de orçamento: registrar uma mudança e ver o histórico, na mesma tela. */
export function OrcamentoPanel({ foco, linhas, inicial, changes, histErro, profileById, filtro, contexto, onClose, onAjuste, onTransfer, corCat }: {
  foco: "novo" | "historico"; linhas: BudgetLine[]; inicial: Pedido; changes: BudgetChange[]; histErro?: string | null; profileById: Map<string, Profile>; filtro?: string | null; contexto?: string;
  onClose: () => void; corCat: (id: string) => string;
  onAjuste: (l: BudgetLine, delta: number, reason: string, date: string) => Promise<void> | void;
  onTransfer: (de: BudgetLine, para: BudgetLine, valor: number, reason: string, date: string) => Promise<void> | void;
}) {
  const [tipo, setTipo] = useState<Tipo>(inicial.modo === "transferencia" && linhas.length > 1 ? "transferencia" : inicial.sinal === -1 ? "reducao" : "aumento");
  const [linha, setLinha] = useState(inicial.linha ?? linhas[0]?.id ?? "");
  const [para, setPara] = useState(linhas.find((l) => l.id !== (inicial.linha ?? linhas[0]?.id))?.id ?? "");
  const [txt, setTxt] = useState(inicial.valor ? String(inicial.valor).replace(".", ",") : "");
  const [motivo, setMotivo] = useState("");
  const [data, setData] = useState<string>(toISO(todayT()));
  const [erro, setErro] = useState("");
  const histRef = useRef<HTMLElement>(null);
  const valRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key !== "Escape" || document.querySelector(".pop")) return; onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => { if (foco === "historico") histRef.current?.scrollIntoView({ block: "start" }); else valRef.current?.focus(); }, [foco]);

  const opts = linhas.map((l) => ({ value: l.id, label: l.category || "Sem nome", hint: brl(l.amount), dot: corCat(l.id) }));
  const A = linhas.find((l) => l.id === linha), B = linhas.find((l) => l.id === para);
  const valor = parseMoney(txt);
  const tr = tipo === "transferencia";
  const depoisA = A ? A.amount + (tr ? -valor : tipo === "aumento" ? valor : -valor) : 0;
  const MOTIVOS = tr ? ["Remanejamento entre categorias", "Cobrir despesa não prevista"] : tipo === "aumento" ? ["Aditivo recebido", "Novo repasse do financiador", "Correção de valor"] : ["Corte do financiador", "Valor devolvido", "Correção de valor"];

  const salvar = () => {
    if (!A) return setErro("Escolha a categoria.");
    if (!(valor > 0)) return setErro("Informe um valor maior que zero.");
    if (tr) {
      if (!B || B.id === A.id) return setErro("Escolha duas categorias diferentes.");
      if (valor > A.amount) return setErro(`“${A.category}” só tem ${brl(A.amount)} de orçamento.`);
    } else if (depoisA < 0) return setErro(`A redução deixaria “${A.category}” com orçamento negativo.`);
    if (!motivo.trim()) return setErro("Conte o motivo da mudança.");
    if (tr) void onTransfer(A, B!, valor, motivo.trim(), data);
    else void onAjuste(A, tipo === "aumento" ? valor : -valor, motivo.trim(), data);
    setTxt(""); setMotivo(""); setErro("");
    setTimeout(() => histRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  };

  const [cat, setCat] = useState<string | null>(filtro ?? null);
  const ids = useMemo(() => new Set(linhas.map((l) => l.id)), [linhas]);
  /** uma transferência são dois registros; aqui viram um só */
  const grupos = useMemo(() => {
    const dele = changes.filter((c) => c.line_id && ids.has(c.line_id));
    const vistos = new Set<string>();
    const out: { a: BudgetChange; b?: BudgetChange }[] = [];
    for (const c of dele) {
      if (c.transfer_id) {
        if (vistos.has(c.transfer_id)) continue;
        vistos.add(c.transfer_id);
        const par = dele.filter((x) => x.transfer_id === c.transfer_id);
        const saida = par.find((x) => x.delta < 0) ?? par[0]!;
        out.push({ a: saida, b: par.find((x) => x !== saida) });
      } else out.push({ a: c });
    }
    return out
      .filter((g) => !cat || g.a.line_id === cat || g.b?.line_id === cat)
      .sort((x, y) => y.a.date.localeCompare(x.a.date) || y.a.created_at.localeCompare(x.a.created_at));
  }, [changes, ids, cat]);
  const resumo = useMemo(() => {
    let mais = 0, menos = 0, trocas = 0;
    for (const g of grupos) { if (g.a.kind === "transferencia") trocas++; else if (g.a.delta > 0) mais += g.a.delta; else menos += -g.a.delta; }
    return { mais, menos, trocas };
  }, [grupos]);
  const meses = useMemo(() => {
    const m = new Map<string, typeof grupos>();
    for (const g of grupos) { const k = g.a.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), g]); }
    return [...m.entries()];
  }, [grupos]);
  const nomeMes = (k: string) => { const t = new Date(`${k}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t[0]!.toUpperCase() + t.slice(1); };


  return (
    <>
      <div className="peek-scrim" onClick={onClose} />
      <aside className="peek bc-peek" aria-label="Orçamento">
        <div className="peek-top">
          <button className="pk-close" onClick={onClose} title="Fechar (Esc)"><ChevronsRight size={16} />Fechar<kbd className="kbd">Esc</kbd></button>
        </div>
        <div className="peek-body">
          <h1 className="bc-title">Orçamento</h1>
          {contexto && <p className="bc-ctx">{contexto}</p>}

          <div className="tlabel bc-sec">Registrar mudança</div>
          <div className="bc-tipos" role="radiogroup" aria-label="Tipo de mudança">
            {([
              ["transferencia", "Transferência", "Move verba de uma categoria para outra", ArrowLeftRight, linhas.length < 2],
              ["aumento", "Aumento", "Entrou mais verba na categoria", Plus, false],
              ["reducao", "Redução", "A categoria ficou com menos verba", Minus, false],
            ] as [Tipo, string, string, LucideIcon, boolean][]).map(([k, t, d, Ic, off]) => (
              <button key={k} role="radio" aria-checked={tipo === k} disabled={off} className={`bc-tipo ${k}${tipo === k ? " on" : ""}`} onClick={() => { setTipo(k); setErro(""); }}>
                <span className="ic"><Ic size={16} /></span><b>{t}</b><small>{d}</small>
              </button>
            ))}
          </div>
          <div className="props">
            <Row icon={Wallet} label={tr ? "Tirar de" : "Categoria"}>
              <Select value={linha} options={opts} onChange={(v) => { setLinha(v); if (v === para) setPara(linhas.find((l) => l.id !== v)?.id ?? ""); setErro(""); }} />
            </Row>
            {tr && <Row icon={ArrowRight} label="Passar para">
              <Select value={para} options={opts.filter((o) => o.value !== linha)} onChange={(v) => { setPara(v); setErro(""); }} />
            </Row>}
            <Row icon={Wallet} label="Valor">
              <div className="bc-money"><span>R$</span>
                <input ref={valRef} inputMode="decimal" placeholder="0,00" value={txt} onChange={(e) => { setTxt(e.target.value); setErro(""); }} onBlur={() => valor && setTxt(valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }))} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
              </div>
            </Row>
            <Row icon={Calendar} label="Data"><FilterDay label="Data" value={data} onPick={(d) => setData(d ?? toISO(todayT()))} /></Row>
          </div>

          {A && valor > 0 && (
            <div className="bc-prev">
              <span><b>{A.category}</b> <s>{brl(A.amount)}</s><ArrowRight size={12} /><em className={depoisA < A.amount ? "neg" : "pos"}>{brl(depoisA)}</em></span>
              {tr && B && <span><b>{B.category}</b> <s>{brl(B.amount)}</s><ArrowRight size={12} /><em className="pos">{brl(B.amount + valor)}</em></span>}
            </div>
          )}

          <div className="tblock">
            <div className="tlabel"><StickyNote size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />Motivo</div>
            <textarea rows={1} placeholder="Por que o orçamento mudou?" value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }} />
            <div className="bc-sug">{MOTIVOS.map((m) => <button key={m} onClick={() => { setMotivo(m); setErro(""); }}>{m}</button>)}</div>
          </div>
          {erro && <p className="bc-erro" role="alert">{erro}</p>}
          <div className="bc-act"><button className="btn-pri" onClick={salvar}>Registrar mudança</button></div>

          <section ref={histRef} className="bc-hist">
            {histErro && <p className="bc-aviso" role="alert"><b>O histórico não está sendo salvo no Supabase.</b> Rode a migração <code>0018_historico_orcamento.sql</code> no SQL Editor. Enquanto isso, as mudanças desta sessão aparecem aqui, mas somem ao recarregar.<small>{histErro}</small></p>}
            <div className="bc-hh">
              <h3><History size={16} />Histórico</h3>
              <span className="bc-tot">
                <b className="pos">+{brl(resumo.mais)}</b><b className="neg">−{brl(resumo.menos)}</b>{resumo.trocas > 0 && <i>{resumo.trocas} {resumo.trocas === 1 ? "transferência" : "transferências"}</i>}
              </span>
            </div>
            <div className="bc-chips">
              <button className={!cat ? "on" : ""} onClick={() => setCat(null)}>Todas</button>
              {linhas.map((l) => <button key={l.id} className={cat === l.id ? "on" : ""} onClick={() => setCat(l.id)}><i style={{ background: corCat(l.id) }} />{l.category}</button>)}
            </div>
            {grupos.length === 0 ? (
              <p className="bc-vazio">Nenhuma mudança registrada ainda. Quando o orçamento de uma categoria mudar, o valor, o motivo e a data ficam aqui.</p>
            ) : meses.map(([k, lista]) => (
              <div key={k} className="bc-mes">
                <h4>{nomeMes(k)}</h4>
                <ul className="bc-list">
                  {lista.map(({ a, b }) => {
                    const autor = a.created_by ? profileById.get(a.created_by) : undefined;
                    const t = a.kind === "transferencia";
                    return (
                      <li key={a.id}>
                        <i className={`bc-dot ${t ? "tr" : a.delta < 0 ? "down" : "up"}`}>{t ? <ArrowLeftRight size={12} /> : a.delta < 0 ? <Minus size={12} /> : <Plus size={12} />}</i>
                        <div className="bc-it">
                          <div className="bc-l1">
                            <span className="bc-what">{t ? <><b>{a.line_name}</b><ArrowRight size={12} /><b>{a.other_line_name}</b></> : <b>{a.line_name}</b>}</span>
                            <span className={`bc-amt ${t ? "" : a.delta < 0 ? "neg" : "pos"}`}>{t ? "" : a.delta < 0 ? "−" : "+"}{brl(Math.abs(a.delta))}</span>
                          </div>
                          <p className="bc-why">{a.reason || "Sem motivo informado."}</p>
                          <div className="bc-l3">
                            <span>{fmtFull(a.date)}</span>
                            <span>{t ? `${a.line_name} ${brl(a.balance_after)}${b ? ` · ${b.line_name} ${brl(b.balance_after)}` : ""}` : `Orçado passou a ${brl(a.balance_after)}`}</span>
                            {autor && <span className="bc-by"><Avatar p={autor} size={16} />{displayName(autor)}</span>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      </aside>
    </>
  );
}

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="prow">
      <span className="pl"><Icon size={15} />{label}</span>
      <div className="pvw">{children}</div>
    </div>
  );
}
