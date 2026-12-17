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
export function AjusteDialog({ linhas, inicial, onClose, onAjuste, onTransfer, corCat }: {
  linhas: BudgetLine[]; inicial: Pedido; onClose: () => void; corCat: (id: string) => string;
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
    onClose();
  };

  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg bc-dlg" role="dialog" aria-label="Alterar orçamento" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dlg-head"><h2>Alterar orçamento</h2><button className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={16} /></button></div>
        <div className="dlg-body">
          <div className="bc-modo">
            <button className={modo === "ajuste" ? "on" : ""} onClick={() => { setModo("ajuste"); setErro(""); }}><Plus size={14} />Aumento ou redução</button>
            <button className={modo === "transferencia" ? "on" : ""} onClick={() => { setModo("transferencia"); setErro(""); }}><ArrowLeftRight size={14} />Transferência</button>
          </div>

          <label className="bc-lb">{modo === "transferencia" ? "Tirar de" : "Categoria"}</label>
          <Select value={linha} options={opts} onChange={(v) => { setLinha(v); if (v === para) setPara(linhas.find((l) => l.id !== v)?.id ?? ""); setErro(""); }} />
          {modo === "transferencia" && (
            <>
              <label className="bc-lb">Passar para</label>
              <Select value={para} options={opts.filter((o) => o.value !== linha)} onChange={(v) => { setPara(v); setErro(""); }} />
            </>
          )}

          <label className="bc-lb">Valor</label>
          <div className="bc-val">
            {modo === "ajuste" && (
              <div className="bc-sinal">
                <button className={sinal === 1 ? "on up" : ""} onClick={() => setSinal(1)}><Plus size={13} />Aumento</button>
                <button className={sinal === -1 ? "on down" : ""} onClick={() => setSinal(-1)}><Minus size={13} />Redução</button>
              </div>
            )}
            <input className="bc-in" inputMode="decimal" placeholder="R$ 0,00" value={txt} onChange={(e) => { setTxt(e.target.value); setErro(""); }} onBlur={() => valor && setTxt(brl(valor))} autoFocus />
          </div>

          {A && valor > 0 && (
            <div className="bc-prev">
              <span><b>{A.category}</b>{brl(A.amount)} <ArrowRight size={13} /> <em className={modo === "transferencia" || delta < 0 ? "neg" : "pos"}>{brl(A.amount + (modo === "transferencia" ? -valor : delta))}</em></span>
              {modo === "transferencia" && B && <span><b>{B.category}</b>{brl(B.amount)} <ArrowRight size={13} /> <em className="pos">{brl(B.amount + valor)}</em></span>}
            </div>
          )}

          <label className="bc-lb">Motivo</label>
          <textarea className="bc-tx" rows={3} placeholder={modo === "transferencia" ? "Ex.: remanejamento para cobrir viagens do semestre" : "Ex.: recebemos aditivo do contrato"} value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(""); }} />

          <div className="bc-data"><label className="bc-lb" style={{ margin: 0 }}>Data da mudança</label><FilterDay label="Data" value={data} onPick={(d) => setData(d ?? toISO(todayT()))} /></div>

          {erro && <p className="bc-erro" role="alert">{erro}</p>}
          <div className="bc-foot"><button className="tool" onClick={onClose}>Cancelar</button><button className="btn-pri" onClick={salvar}>Registrar mudança</button></div>
        </div>
      </div>
    </>
  );
}

/** Linha do tempo das mudanças de orçamento do exercício. */
export function HistoricoDialog({ changes, linhas, profileById, filtro, onClose, corCat }: {
  changes: BudgetChange[]; linhas: BudgetLine[]; profileById: Map<string, Profile>; filtro?: string | null; onClose: () => void; corCat: (id: string) => string;
}) {
  const [cat, setCat] = useState<string | null>(filtro ?? null);
  const ids = useMemo(() => new Set(linhas.map((l) => l.id)), [linhas]);
  const lista = useMemo(() => changes.filter((c) => c.line_id && ids.has(c.line_id) && (!cat || c.line_id === cat)).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)), [changes, ids, cat]);
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg dlg-wide bc-dlg" role="dialog" aria-label="Histórico do orçamento" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dlg-head"><h2>Histórico do orçamento</h2><button className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={16} /></button></div>
        <div className="dlg-body">
          <div className="bc-chips">
            <button className={!cat ? "on" : ""} onClick={() => setCat(null)}>Todas</button>
            {linhas.map((l) => <button key={l.id} className={cat === l.id ? "on" : ""} onClick={() => setCat(l.id)}><i style={{ background: corCat(l.id) }} />{l.category}</button>)}
          </div>
          {lista.length === 0 ? (
            <p className="bc-vazio">Nenhuma mudança registrada. Quando o orçamento de uma categoria for alterado, o valor, o motivo e a data aparecem aqui.</p>
          ) : (
            <ul className="bc-list">
              {lista.map((c) => {
                const autor = c.created_by ? profileById.get(c.created_by) : undefined;
                const tr = c.kind === "transferencia";
                return (
                  <li key={c.id}>
                    <div className={`bc-ic ${c.delta < 0 ? "down" : "up"}`}>{tr ? <ArrowLeftRight size={14} /> : c.delta < 0 ? <Minus size={14} /> : <Plus size={14} />}</div>
                    <div className="bc-main">
                      <div className="bc-l1">
                        <b>{c.line_name}</b>
                        <span className={c.delta < 0 ? "neg" : "pos"}>{c.delta < 0 ? "−" : "+"}{brl(Math.abs(c.delta))}</span>
                      </div>
                      <div className="bc-l2">
                        {tr ? (c.delta < 0 ? `Transferência para ${c.other_line_name}` : `Transferência de ${c.other_line_name}`) : c.delta < 0 ? "Redução" : "Aumento"} · orçado passou a {brl(c.balance_after)}
                      </div>
                      <p className="bc-why">{c.reason || "Sem motivo informado."}</p>
                      <div className="bc-l3">
                        <span>{fmtFull(c.date)}</span>
                        {autor && <span className="bc-by"><Avatar p={autor} size={16} />{displayName(autor)}</span>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

export const IconeHistorico = History;
