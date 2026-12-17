import { useMemo, useState } from "react";
import { ArrowLeftRight, ArrowRight, History, Minus, Plus, X } from "lucide-react";
import { Select } from "../components/Select";
import { FilterDay, Avatar, displayName } from "../components/ui";
import { brl, parseMoney } from "../lib/finance";
import { fmtFull, toISO, todayT } from "../lib/dates";
import type { BudgetChange, BudgetLine, Profile } from "../lib/types";
import "./budgetchanges.css";

export interface Pedido { modo: "ajuste" | "transferencia"; linha?: string; sinal?: 1 | -1; valor?: number }

/** Aumento, redução ou transferência de orçamento, sempre com motivo. */
function AjustePane({ linhas, inicial, onClose, onDone, onAjuste, onTransfer, corCat }: {
  linhas: BudgetLine[]; inicial: Pedido; onClose: () => void; onDone: () => void; corCat: (id: string) => string;
  onAjuste: (l: BudgetLine, delta: number, reason: string, date: string) => Promise<void> | void;
  onTransfer: (de: BudgetLine, para: BudgetLine, valor: number, reason: string, date: string) => Promise<void> | void;
}) {
  const [modo, setModo] = useState(inicial.modo);
  const [linha, setLinha] = useState(inicial.linha ?? linhas[0]?.id ?? "");
  const [para, setPara] = useState(linhas.find((l) => l.id !== (inicial.linha ?? linhas[0]?.id))?.id ?? "");
  const [sinal, setSinal] = useState<1 | -1>(inicial.sinal ?? 1);
  const [txt, setTxt] = useState(inicial.valor ? String(inicial.valor).replace(".", ",") : "");
  const [motivo, setMotivo] = useState("");
  const [data, setData] = useState<string>(toISO(todayT()));
  const [erro, setErro] = useState("");

  const opts = linhas.map((l) => ({ value: l.id, label: l.category || "Sem nome", hint: brl(l.amount), dot: corCat(l.id) }));
  const A = linhas.find((l) => l.id === linha), B = linhas.find((l) => l.id === para);
  const valor = parseMoney(txt);
  const delta = sinal * valor;

  const salvar = () => {
    if (!A) return setErro("Escolha a categoria.");
    if (!(valor > 0)) return setErro("Informe um valor maior que zero.");
    if (modo === "transferencia") {
      if (!B || B.id === A.id) return setErro("Escolha duas categorias diferentes.");
      if (valor > A.amount) return setErro(`“${A.category}” só tem ${brl(A.amount)} de orçamento.`);
    } else if (A.amount + delta < 0) return setErro(`A redução deixaria “${A.category}” com orçamento negativo.`);
    if (!motivo.trim()) return setErro("Conte o motivo da mudança.");
    if (modo === "transferencia") void onTransfer(A, B!, valor, motivo.trim(), data);
    else void onAjuste(A, delta, motivo.trim(), data);
    onDone();
  };

  const depoisA = A ? A.amount + (modo === "transferencia" ? -valor : delta) : 0;
  const MOTIVOS = modo === "transferencia" ? ["Remanejamento entre categorias", "Cobrir despesa não prevista", "Ajuste de plano de trabalho"] : sinal === 1 ? ["Aditivo recebido", "Novo repasse do financiador", "Correção de valor"] : ["Corte do financiador", "Valor devolvido", "Correção de valor"];

  return (
    <>
        <div className="bc-body">
          <div className="bc-modo">
            <button className={modo === "ajuste" ? "on" : ""} onClick={() => { setModo("ajuste"); setErro(""); }}><span className="ic"><Plus size={14} /></span>Aumento ou redução</button>
            <button className={modo === "transferencia" ? "on" : ""} onClick={() => { setModo("transferencia"); setErro(""); }}><span className="ic"><ArrowLeftRight size={14} /></span>Transferência</button>
          </div>

          <div className={`bc-cats${modo === "transferencia" ? " dois" : ""}`}>
            <div>
              <label className="bc-lb">{modo === "transferencia" ? "Tirar de" : "Categoria"}</label>
              <Select value={linha} options={opts} onChange={(v) => { setLinha(v); if (v === para) setPara(linhas.find((l) => l.id !== v)?.id ?? ""); setErro(""); }} />
            </div>
            {modo === "transferencia" && <>
              <span className="bc-seta"><ArrowRight size={16} /></span>
              <div>
                <label className="bc-lb">Passar para</label>
                <Select value={para} options={opts.filter((o) => o.value !== linha)} onChange={(v) => { setPara(v); setErro(""); }} />
              </div>
            </>}
          </div>

          <label className="bc-lb">{modo === "transferencia" ? "Valor a transferir" : "Valor"}</label>
          <div className="bc-val">
            {modo === "ajuste" && (
              <div className="bc-sinal">
                <button className={sinal === 1 ? "on up" : ""} onClick={() => setSinal(1)}><Plus size={14} />Aumento</button>
                <button className={sinal === -1 ? "on down" : ""} onClick={() => setSinal(-1)}><Minus size={14} />Redução</button>
              </div>
            )}
            <div className="bc-money">
              <span>R$</span>
              <input inputMode="decimal" placeholder="0,00" value={txt} onChange={(e) => { setTxt(e.target.value); setErro(""); }} onBlur={() => valor && setTxt(valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }))} autoFocus />
            </div>
          </div>

          {A && (
            <div className={`bc-prev${valor > 0 ? "" : " off"}`}>
              <div className="bc-pv">
                <small>{A.category}</small>
                <div><span>{brl(A.amount)}</span><ArrowRight size={13} /><b className={valor > 0 ? (depoisA < A.amount ? "neg" : "pos") : ""}>{valor > 0 ? brl(depoisA) : "—"}</b></div>
              </div>
              {modo === "transferencia" && B && (
                <div className="bc-pv">
                  <small>{B.category}</small>
                  <div><span>{brl(B.amount)}</span><ArrowRight size={13} /><b className={valor > 0 ? "pos" : ""}>{valor > 0 ? brl(B.amount + valor) : "—"}</b></div>
                </div>
              )}
            </div>
          )}

          <label className="bc-lb">Motivo</label>
          <div className="bc-sug">{MOTIVOS.map((m) => <button key={m} onClick={() => { setMotivo(m); setErro(""); }}>{m}</button>)}</div>
          <textarea className="bc-tx" rows={3} placeholder="Explique por que o orçamento mudou" value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} />

          <div className="bc-data"><span className="bc-lb" style={{ margin: 0 }}>Data da mudança</span><FilterDay label="Data" value={data} onPick={(d) => setData(d ?? toISO(todayT()))} /></div>
          {erro && <p className="bc-erro" role="alert">{erro}</p>}
        </div>
        <div className="bc-foot"><button className="tool" onClick={onClose}>Cancelar</button><button className="btn-pri" onClick={salvar}>Registrar mudança</button></div>
    </>
  );
}

/** Linha do tempo das mudanças de orçamento do exercício. */
function HistoricoPane({ changes, linhas, profileById, filtro, corCat }: {
  changes: BudgetChange[]; linhas: BudgetLine[]; profileById: Map<string, Profile>; filtro?: string | null; corCat: (id: string) => string;
}) {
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
        <div className="bc-body">
          <div className="bc-sum">
            <div><small>Aumentos</small><b className="pos">+{brl(resumo.mais)}</b></div>
            <div><small>Reduções</small><b className="neg">−{brl(resumo.menos)}</b></div>
            <div><small>Transferências</small><b>{resumo.trocas}</b></div>
          </div>
          <div className="bc-chips">
            <button className={!cat ? "on" : ""} onClick={() => setCat(null)}>Todas</button>
            {linhas.map((l) => <button key={l.id} className={cat === l.id ? "on" : ""} onClick={() => setCat(l.id)}><i style={{ background: corCat(l.id) }} />{l.category}</button>)}
          </div>
          {grupos.length === 0 ? (
            <div className="bc-vazio"><History size={26} /><b>Nenhuma mudança registrada</b><span>Quando o orçamento de uma categoria for alterado, o valor, o motivo e a data aparecem aqui.</span></div>
          ) : meses.map(([k, lista]) => (
            <section key={k} className="bc-mes">
              <h4>{nomeMes(k)}</h4>
              <ul className="bc-list">
                {lista.map(({ a, b }) => {
                  const autor = a.created_by ? profileById.get(a.created_by) : undefined;
                  const tr = a.kind === "transferencia";
                  return (
                    <li key={a.id}>
                      <div className={`bc-ic ${tr ? "tr" : a.delta < 0 ? "down" : "up"}`}>{tr ? <ArrowLeftRight size={15} /> : a.delta < 0 ? <Minus size={15} /> : <Plus size={15} />}</div>
                      <div className="bc-card">
                        <div className="bc-l1">
                          <span className="bc-what">
                            {tr ? <><b>{a.line_name}</b><ArrowRight size={13} /><b>{a.other_line_name}</b></> : <><b>{a.line_name}</b><em>{a.delta < 0 ? "Redução" : "Aumento"}</em></>}
                          </span>
                          <span className={`bc-amt ${tr ? "" : a.delta < 0 ? "neg" : "pos"}`}>{tr ? "" : a.delta < 0 ? "−" : "+"}{brl(Math.abs(a.delta))}</span>
                        </div>
                        <p className="bc-why">{a.reason || "Sem motivo informado."}</p>
                        <div className="bc-l3">
                          <span>{fmtFull(a.date)}</span>
                          <span>{tr ? `${a.line_name} ${brl(a.balance_after)}${b ? ` · ${b.line_name} ${brl(b.balance_after)}` : ""}` : `Orçado passou a ${brl(a.balance_after)}`}</span>
                          {autor && <span className="bc-by"><Avatar p={autor} size={16} />{displayName(autor)}</span>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
    </>
  );
}

export const IconeHistorico = History;

/** Uma janela só: registrar a mudança e consultar o histórico, em abas. */
export function OrcamentoDialog({ aba: abaIni, linhas, inicial, changes, profileById, filtro, contexto, onClose, onAjuste, onTransfer, corCat }: {
  aba: "alterar" | "historico"; linhas: BudgetLine[]; inicial: Pedido; changes: BudgetChange[]; profileById: Map<string, Profile>; filtro?: string | null; contexto?: string;
  onClose: () => void; corCat: (id: string) => string;
  onAjuste: (l: BudgetLine, delta: number, reason: string, date: string) => Promise<void> | void;
  onTransfer: (de: BudgetLine, para: BudgetLine, valor: number, reason: string, date: string) => Promise<void> | void;
}) {
  const [aba, setAba] = useState(abaIni);
  const total = changes.filter((c) => c.line_id && linhas.some((l) => l.id === c.line_id)).length;
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg bc-dlg" role="dialog" aria-label="Orçamento" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="bc-head">
          <div><h2>Orçamento</h2>{contexto && <p>{contexto}</p>}</div>
          <button className="bc-x" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="bc-tabs" role="tablist">
          <button role="tab" aria-selected={aba === "alterar"} className={aba === "alterar" ? "on" : ""} onClick={() => setAba("alterar")}><ArrowLeftRight size={14} />Alterar orçamento</button>
          <button role="tab" aria-selected={aba === "historico"} className={aba === "historico" ? "on" : ""} onClick={() => setAba("historico")}><History size={14} />Histórico{total > 0 && <em>{total}</em>}</button>
        </div>
        {aba === "alterar"
          ? <AjustePane linhas={linhas} inicial={inicial} corCat={corCat} onAjuste={onAjuste} onTransfer={onTransfer} onClose={onClose} onDone={() => setAba("historico")} />
          : <HistoricoPane changes={changes} linhas={linhas} profileById={profileById} filtro={filtro} corCat={corCat} />}
      </div>
    </>
  );
}
