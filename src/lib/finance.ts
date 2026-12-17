import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEMO, supabase } from "./supabase";
import { DAY, toISO, todayT } from "./dates";
import type { BudgetChange, BudgetLine, Expense, ExpenseStatus, Project, Urgency } from "./types";
import { MARCA_EXEMPLO } from "./exemplos";

export const STATUS_FIN: { key: ExpenseStatus; label: string; color: string }[] = [
  { key: "planejado", label: "Planejado", color: "#eeaf19" },
  { key: "realizado", label: "Executado", color: "#1c8846" },
];
export const URGENCIAS: { key: Urgency; label: string; color: string; rank: number }[] = [
  { key: "baixa", label: "Baixa", color: "#6b7a8c", rank: 1 },
  { key: "media", label: "Média", color: "#2563b0", rank: 2 },
  { key: "alta", label: "Alta", color: "#e0780f", rank: 3 },
  { key: "urgente", label: "Urgente", color: "#c23b4e", rank: 4 },
];
export type Soma = Record<ExpenseStatus, number>;
export const somaVazia = (): Soma => ({ planejado: 0, realizado: 0 });
/** Tudo que ainda não foi pago, mas já está previsto ou a caminho. */
export const aPagar = (s: Soma) => s.planejado;

const CATEGORIAS_EXEMPLO = ["Pessoal", "Viagens e eventos", "Serviços de terceiros", "Comunicação"];

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const brlShort = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : Math.abs(n) >= 10_000 ? `R$ ${Math.round(n / 1000).toLocaleString("pt-BR")} mil` : brl(n);

/** Aceita "1.234,56", "1234,56", "1234.56" e "R$ 1.234". */
export function parseMoney(s: string): number {
  const t = s.replace(/[^\d,.-]/g, "");
  if (!t) return 0;
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "");
  const n = parseFloat(norm);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

const demoFinance = (projects: Project[], real = false) => {
  const lines: BudgetLine[] = [];
  const expenses: Expense[] = [];
  const d = (n: number) => toISO(todayT() + n * DAY);
  const modelo: [string, number, [string, number, number, ExpenseStatus][]][] = [
    ["Pessoal", 0.45, [["Bolsas e salários — nov", 0.16, -25, "realizado"], ["Bolsas e salários — dez", 0.16, -2, "planejado"], ["Bolsas e salários — jan", 0.16, 28, "planejado"]]],
    ["Viagens e eventos", 0.25, [["Passagens — oficina", 0.07, -12, "realizado"], ["Hospedagem — encontro regional", 0.06, 20, "planejado"], ["Inscrição em congresso", 0.02, -6, "planejado"]]],
    ["Serviços de terceiros", 0.2, [["Consultoria de dados", 0.1, -8, "realizado"], ["Diagramação do relatório", 0.05, 35, "planejado"]]],
    ["Comunicação", 0.1, [["Impressão de materiais", 0.03, 14, "planejado"]]],
  ];
  projects.filter((p) => !p.archived).forEach((p, pi) => {
    const total = [480_000, 250_000, 360_000, 180_000, 120_000, 90_000, 150_000][pi % 7]!;
    modelo.forEach(([cat, share, ex], i) => {
      const id = real ? crypto.randomUUID() : `bl-${p.id}-${i}`;
      lines.push({ id, project_id: p.id, category: cat, amount: Math.round(total * share), position: i });
      ex.forEach(([desc, v, off, status], j) =>
        expenses.push({ id: real ? crypto.randomUUID() : `ex-${id}-${j}`, project_id: p.id, line_id: id, description: desc, amount: Math.round(total * v), date: d(off), status, notes: MARCA_EXEMPLO, assignee_ids: [], remarks: "", urgency: real ? null : status === "realizado" ? null : off < 0 ? "urgente" : off < 15 ? "alta" : "media" }),
      );
    });
  });
  return { lines, expenses };
};

/** Antes da migração 0010 as colunas novas não existem: só as envia quando têm valor. */
const semVazios = (e: Expense) => {
  const { assignee_ids, urgency, remarks, ...resto } = e;
  return { ...resto, ...(assignee_ids.length ? { assignee_ids } : {}), ...(urgency ? { urgency } : {}), ...(remarks ? { remarks } : {}) };
};

/** Orçamento por categoria e lançamentos (realizados e planejados) dos projetos da gerência. */
export function useFinance(projects: Project[], fail: (msg: string) => void) {
  const [lines, setLines] = useState<BudgetLine[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [changes, setChanges] = useState<BudgetChange[]>([]);
  const [histErro, setHistErro] = useState<string | null>(null);
  const locais = useRef(new Map<string, BudgetChange>());
  const [loading, setLoading] = useState(true);
  const key = projects.map((p) => p.id).join(",");

  useEffect(() => {
    if (!projects.length) { setLines([]); setExpenses([]); setChanges([]); setLoading(false); return; }
    if (DEMO) { const d = demoFinance(projects); setLines(d.lines); setExpenses(d.expenses); setLoading(false); return; }
    let vivo = true;
    setLoading(true);
    const ids = projects.map((p) => p.id);
    void Promise.all([
      supabase!.from("budget_lines").select("*").in("project_id", ids).order("position"),
      supabase!.from("expenses").select("*").in("project_id", ids).order("created_at", { ascending: true }),
      supabase!.from("budget_changes").select("*").in("project_id", ids).order("date", { ascending: false }).order("created_at", { ascending: false }),
    ]).then(([l, e, c]) => {
      if (!vivo) return;
      if (l.error || e.error) fail("Não foi possível carregar as finanças. Rode a migração 0008_financas.sql no Supabase.");
      setLines(((l.data ?? []) as BudgetLine[]).map((x) => ({ ...x, amount: +x.amount })));
      setExpenses(((e.data ?? []) as Expense[]).map((x) => ({ ...x, amount: +x.amount, status: (x.status === "realizado" ? "realizado" : "planejado") as Expense["status"], assignee_ids: x.assignee_ids ?? [], urgency: x.urgency ?? null, remarks: x.remarks ?? "" })));
      const doServidor = c.error ? [] : ((c.data ?? []) as BudgetChange[]).map((x) => ({ ...x, delta: +x.delta, balance_after: +x.balance_after }));
      setHistErro(c.error ? c.error.message : null);
      // o que acabou de ser registrado nesta sessão não some se a recarga não o trouxer
      const ids = new Set(doServidor.map((x) => x.id));
      setChanges([...[...locais.current.values()].filter((x) => !ids.has(x.id)), ...doServidor].sort((x, y) => y.date.localeCompare(x.date) || y.created_at.localeCompare(x.created_at)));
      setLoading(false);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const addLine = useCallback(async (project_id: string, category = "Nova categoria", amount = 0, exercise_id: string | null = null) => {
    const row: BudgetLine = { id: crypto.randomUUID(), project_id, category, amount, position: Date.now(), ...(exercise_id ? { exercise_id } : {}) };
    setLines((l) => [...l, row]);
    if (DEMO) return row;
    const { error } = await supabase!.from("budget_lines").insert(row);
    if (error) { setLines((l) => l.filter((x) => x.id !== row.id)); fail("Não foi possível criar a categoria."); return null; }
    return row;
  }, [fail]);

  const updateLine = useCallback(async (id: string, patch: Partial<BudgetLine>) => {
    setLines((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if (DEMO) return;
    const { error } = await supabase!.from("budget_lines").update(patch).eq("id", id);
    if (error) fail("Não foi possível salvar a categoria.");
  }, [fail]);

  const deleteLine = useCallback(async (id: string) => {
    if (expenses.some((e) => e.line_id === id)) { fail("Esta categoria tem lançamentos. Mova ou exclua os lançamentos antes."); return; }
    setLines((l) => l.filter((x) => x.id !== id));
    if (DEMO) return;
    const { error } = await supabase!.from("budget_lines").delete().eq("id", id);
    if (error) fail("Não foi possível excluir a categoria.");
  }, [expenses, fail]);

  /** Muda o orçado de uma categoria e registra o porquê. Sem a migração 0018, a mudança vale mas não fica no histórico. */
  const ajustarOrcamento = useCallback(async (line: BudgetLine, delta: number, reason: string, date: string) => {
    const novo = Math.round((line.amount + delta) * 100) / 100;
    const reg: BudgetChange = { id: crypto.randomUUID(), project_id: line.project_id, line_id: line.id, line_name: line.category, kind: "ajuste", delta, balance_after: novo, reason, date, created_at: new Date().toISOString() };
    setLines((l) => l.map((x) => (x.id === line.id ? { ...x, amount: novo } : x)));
    setChanges((c) => [reg, ...c]);
    locais.current.set(reg.id, reg);
    if (DEMO) return;
    const up = await supabase!.from("budget_lines").update({ amount: novo }).eq("id", line.id);
    if (up.error) { setLines((l) => l.map((x) => (x.id === line.id ? line : x))); setChanges((c) => c.filter((x) => x.id !== reg.id)); locais.current.delete(reg.id); fail("Não foi possível alterar o orçamento."); return; }
    const { created_at, ...envio } = reg; void created_at;
    const ins = await supabase!.from("budget_changes").insert(envio);
    if (ins.error) { setHistErro(ins.error.message); fail("O orçamento mudou, mas o registro do histórico não foi salvo. Rode a migração 0018 no Supabase."); } else { setHistErro(null); locais.current.delete(reg.id); }
  }, [fail]);

  const transferirOrcamento = useCallback(async (de: BudgetLine, para: BudgetLine, valor: number, reason: string, date: string) => {
    const tid = crypto.randomUUID(), agora = new Date().toISOString();
    const nDe = Math.round((de.amount - valor) * 100) / 100, nPara = Math.round((para.amount + valor) * 100) / 100;
    const base = { project_id: de.project_id, kind: "transferencia" as const, reason, date, transfer_id: tid, created_at: agora };
    const regs: BudgetChange[] = [
      { ...base, id: crypto.randomUUID(), line_id: de.id, line_name: de.category, delta: -valor, balance_after: nDe, other_line_name: para.category },
      { ...base, id: crypto.randomUUID(), line_id: para.id, line_name: para.category, delta: valor, balance_after: nPara, other_line_name: de.category },
    ];
    setLines((l) => l.map((x) => (x.id === de.id ? { ...x, amount: nDe } : x.id === para.id ? { ...x, amount: nPara } : x)));
    setChanges((c) => [...regs, ...c]);
    regs.forEach((r) => locais.current.set(r.id, r));
    if (DEMO) return;
    const [a, b] = await Promise.all([supabase!.from("budget_lines").update({ amount: nDe }).eq("id", de.id), supabase!.from("budget_lines").update({ amount: nPara }).eq("id", para.id)]);
    if (a.error || b.error) { setLines((l) => l.map((x) => (x.id === de.id ? de : x.id === para.id ? para : x))); setChanges((c) => c.filter((x) => x.transfer_id !== tid)); regs.forEach((r) => locais.current.delete(r.id)); fail("Não foi possível transferir o orçamento."); return; }
    const ins = await supabase!.from("budget_changes").insert(regs.map(({ created_at, ...r }) => { void created_at; return r; }));
    if (ins.error) { setHistErro(ins.error.message); fail("A transferência foi feita, mas o registro do histórico não foi salvo. Rode a migração 0018 no Supabase."); } else { setHistErro(null); regs.forEach((r) => locais.current.delete(r.id)); }
  }, [fail]);

  const addExpense = useCallback(async (e: Omit<Expense, "id" | "notes"> & { notes?: string }) => {
    const row: Expense = { notes: "", ...e, id: crypto.randomUUID() };
    setExpenses((l) => [...l, row]);
    if (DEMO) return row;
    const { error } = await supabase!.from("expenses").insert(semVazios(row));
    if (error) { setExpenses((l) => l.filter((x) => x.id !== row.id)); fail("Não foi possível criar o lançamento. As migrações 0010 e 0011 foram executadas?"); return null; }
    return row;
  }, [fail]);

  const updateExpense = useCallback(async (id: string, patch: Partial<Expense>) => {
    setExpenses((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    if (DEMO) return;
    const { error } = await supabase!.from("expenses").update(patch).eq("id", id);
    if (error) fail("Não foi possível salvar o lançamento.");
  }, [fail]);

  const deleteExpense = useCallback(async (id: string) => {
    setExpenses((l) => l.filter((x) => x.id !== id));
    if (DEMO) return;
    const { error } = await supabase!.from("expenses").delete().eq("id", id);
    if (error) fail("Não foi possível excluir o lançamento.");
  }, [fail]);

  /** Cria categorias e lançamentos de exemplo nos projetos que ainda não têm orçamento. */
  const seedExamples = useCallback(async () => {
    const vazios = projects.filter((p) => !lines.some((l) => l.project_id === p.id));
    if (!vazios.length) { fail("Todos os projetos já têm orçamento. Os exemplos entram só em projetos sem categorias."); return; }
    const d = demoFinance(vazios, true);
    if (!DEMO) {
      const a = await supabase!.from("budget_lines").insert(d.lines);
      if (a.error) { fail("Não foi possível criar os exemplos. A migração 0008 foi executada?"); return; }
      const b = await supabase!.from("expenses").insert(d.expenses.map(semVazios));
      if (b.error) { await supabase!.from("budget_lines").delete().in("id", d.lines.map((l) => l.id)); fail("Não foi possível criar os lançamentos de exemplo."); return; }
    }
    setLines((l) => [...l, ...d.lines]);
    setExpenses((l) => [...l, ...d.expenses]);
  }, [projects, lines, fail]);

  /** Remove os lançamentos de exemplo e as categorias de exemplo que ficaram vazias. */
  const clearExamples = useCallback(async () => {
    const exIds = expenses.filter((e) => e.notes === MARCA_EXEMPLO).map((e) => e.id);
    const restantes = expenses.filter((e) => e.notes !== MARCA_EXEMPLO);
    const lineIds = lines.filter((l) => CATEGORIAS_EXEMPLO.includes(l.category) && !restantes.some((e) => e.line_id === l.id)).map((l) => l.id);
    if (!DEMO) {
      if (exIds.length) { const a = await supabase!.from("expenses").delete().in("id", exIds); if (a.error) { fail("Não foi possível remover os lançamentos de exemplo."); return; } }
      if (lineIds.length) { const b = await supabase!.from("budget_lines").delete().in("id", lineIds); if (b.error) { fail("Não foi possível remover as categorias de exemplo."); return; } }
    }
    setExpenses(restantes);
    setLines((l) => l.filter((x) => !lineIds.includes(x.id)));
  }, [expenses, lines, fail]);

  /** Totais por projeto, por categoria e por mês, separados por situação. */
  const totals = useMemo(() => {
    const byProject = new Map<string, { budget: number } & Soma>();
    const byLine = new Map<string, Soma>();
    const byMonth = new Map<string, Soma>();
    for (const p of projects) byProject.set(p.id, { budget: 0, ...somaVazia() });
    for (const l of lines) { const t = byProject.get(l.project_id); if (t) t.budget += l.amount; }
    for (const e of expenses) {
      const t = byProject.get(e.project_id);
      if (t) t[e.status] += e.amount;
      const k = byLine.get(e.line_id) ?? somaVazia();
      k[e.status] += e.amount;
      byLine.set(e.line_id, k);
      if (e.date) { const m = e.date.slice(0, 7); const x = byMonth.get(m) ?? somaVazia(); x[e.status] += e.amount; byMonth.set(m, x); }
    }
    return { byProject, byLine, byMonth };
  }, [projects, lines, expenses]);

  return { lines, expenses, changes, histErro, ajustarOrcamento, transferirOrcamento, loading, totals, seedExamples, clearExamples, addLine, updateLine, deleteLine, addExpense, updateExpense, deleteExpense };
}
