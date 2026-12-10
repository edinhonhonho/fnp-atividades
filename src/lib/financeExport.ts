import { STATUS_FIN, URGENCIAS, aPagar, brl, somaVazia, type Soma } from "./finance";
import type { BudgetLine, Expense, Profile, Project } from "./types";

const soma = (s: Soma) => s.planejado + s.aguardando + s.enviado + s.realizado;
const bd = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const nomeStatus = (k: string) => STATUS_FIN.find((s) => s.key === k)?.label ?? k;
const nomeUrg = (k: string | null) => URGENCIAS.find((u) => u.key === k)?.label ?? "";
const nomePessoa = (p?: Profile) => p?.full_name || p?.email?.split("@")[0] || "";

export const JANELA_PRAZO = 7;
/** Dias até o prazo (negativo = já passou). */
export function diasAte(iso: string, hoje: string) {
  return Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(hoje + "T00:00:00Z")) / 86_400_000);
}
export const prazoCritico = (e: Expense, hoje: string) => e.status !== "realizado" && !!e.date && diasAte(e.date, hoje) <= JANELA_PRAZO;
export function textoPrazo(d: number) {
  return d < 0 ? `venceu há ${-d} ${-d === 1 ? "dia" : "dias"}` : d === 0 ? "vence hoje" : d === 1 ? "vence amanhã" : `vence em ${d} dias`;
}

function baixar(nome: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "projeto";
const dia = () => new Date().toISOString().slice(0, 10);

/** CSV em pt-BR: separador ";", vírgula decimal e BOM para abrir direto no Excel. */
function csv(linhas: (string | number)[][]) {
  const cel = (v: string | number) => {
    const t = typeof v === "number" ? String(v).replace(".", ",") : v;
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return new Blob(["﻿" + linhas.map((l) => l.map(cel).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
}

interface Dados { projeto: Project; lines: BudgetLine[]; expenses: Expense[]; pessoas: Map<string, Profile>; }

export function csvLancamentos(projetos: Project[], lines: BudgetLine[], expenses: Expense[], pessoas: Map<string, Profile>, nomeArquivo: string) {
  const cab = ["Projeto", "Categoria", "Descrição", "Prazo", "Responsáveis", "Valor (R$)", "Situação", "Urgência"];
  const linhas: (string | number)[][] = [cab];
  for (const p of projetos) {
    for (const e of expenses.filter((x) => x.project_id === p.id)) {
      linhas.push([
        p.name,
        lines.find((l) => l.id === e.line_id)?.category ?? "",
        e.description,
        bd(e.date),
        e.assignee_ids.map((id) => nomePessoa(pessoas.get(id))).filter(Boolean).join(", "),
        e.amount,
        nomeStatus(e.status),
        nomeUrg(e.urgency),
      ]);
    }
  }
  baixar(`${nomeArquivo}-lancamentos-${dia()}.csv`, csv(linhas));
}

export function csvCategorias(projetos: Project[], lines: BudgetLine[], byLine: Map<string, Soma>, nomeArquivo: string) {
  const linhas: (string | number)[][] = [["Projeto", "Categoria", "Orçado (R$)", "Realizado (R$)", "Enviado para pagamento (R$)", "Aguardando parceiros (R$)", "Planejado (R$)", "Saldo (R$)", "Uso (%)"]];
  for (const p of projetos) {
    for (const l of lines.filter((x) => x.project_id === p.id)) {
      const k = byLine.get(l.id) ?? somaVazia();
      linhas.push([p.name, l.category, l.amount, k.realizado, k.enviado, k.aguardando, k.planejado, l.amount - soma(k), l.amount ? Math.round((soma(k) / l.amount) * 1000) / 10 : 0]);
    }
  }
  baixar(`${nomeArquivo}-categorias-${dia()}.csv`, csv(linhas));
}

const hex = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** Relatório em PDF (paisagem): resumo, alertas de prazo, categorias e lançamentos. */
export async function pdfRelatorio({ projeto, lines, expenses, pessoas }: Dados, byLine: Map<string, Soma>, area: string, hoje: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), M = 36;
  const NAVY = hex("#103758"), VERM = hex("#c23b4e"), CINZA = hex("#6b7a8c");
  const tot = somaVazia();
  for (const e of expenses) tot[e.status] += e.amount;
  const budget = lines.reduce((a, l) => a + l.amount, 0);

  // cabeçalho
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 54, "F");
  doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(17);
  doc.text("Relatório financeiro", M, 33);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10.5);
  doc.text(`${projeto.name}  ·  ${area}  ·  gerado em ${bd(hoje)}`, W - M, 33, { align: "right" });

  // resumo
  let y = 78;
  doc.setTextColor(...CINZA); doc.setFontSize(9.5); doc.text("ORÇAMENTO DO PROJETO", M, y);
  doc.setTextColor(...NAVY); doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text(brl(budget), M, y + 22);
  const pct = budget ? Math.round((soma(tot) / budget) * 100) : 0;
  doc.setFontSize(20); doc.setTextColor(...(pct > 100 ? VERM : NAVY)); doc.text(`${pct}%`, W - M, y + 22, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...CINZA); doc.text("comprometido", W - M, y + 35, { align: "right" });
  // barra empilhada
  const base = Math.max(budget, soma(tot), 1), bw = W - 2 * M;
  const barra: [string, number][] = [
    ["#1c8846", tot.realizado], ["#2563b0", tot.enviado], ["#8a5cc2", tot.aguardando], ["#eeaf19", tot.planejado], ["#d5dbe3", Math.max(budget - soma(tot), 0)],
  ];
  let x = M; const by = y + 46;
  for (const [c, v] of barra) { if (v <= 0) continue; const w = (v / base) * bw; doc.setFillColor(...hex(c)); doc.rect(x, by, w, 10, "F"); x += w; }
  // legenda
  const itens: [string, string, number][] = [
    ["#1c8846", "Realizado", tot.realizado], ["#2563b0", "Enviado para pagamento", tot.enviado], ["#8a5cc2", "Aguardando parceiros", tot.aguardando],
    ["#eeaf19", "Planejado", tot.planejado], ["#d5dbe3", "Não executado", budget - soma(tot)],
  ];
  const cw = bw / itens.length;
  itens.forEach(([c, nome, v], i) => {
    const lx = M + i * cw;
    doc.setFillColor(...hex(c)); doc.rect(lx, by + 22, 3, 30, "F");
    doc.setTextColor(...CINZA); doc.setFontSize(8.5); doc.text(nome, lx + 8, by + 30);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.setTextColor(...(v < 0 ? VERM : NAVY)); doc.text(brl(v), lx + 8, by + 44);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...CINZA); doc.text(budget ? `${Math.round((v / budget) * 100)}% do orçamento` : "", lx + 8, by + 54);
  });
  y = by + 76;

  // prazos próximos
  const criticos = expenses.filter((e) => prazoCritico(e, hoje)).sort((a, b) => (a.date! < b.date! ? -1 : 1));
  if (criticos.length) {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M },
      head: [[`Atenção aos prazos (${criticos.length})`, "Categoria", "Prazo", "Situação", "Valor"]],
      body: criticos.map((e) => [e.description || "(sem descrição)", lines.find((l) => l.id === e.line_id)?.category ?? "", `${bd(e.date)} — ${textoPrazo(diasAte(e.date!, hoje))}`, nomeStatus(e.status), brl(e.amount)]),
      headStyles: { fillColor: VERM, textColor: 255, fontSize: 9 }, styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: { 4: { halign: "right" } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;
  }

  // categorias
  doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(...NAVY);
  if (y > 470) { doc.addPage(); y = 50; }
  doc.text("Orçamento por categoria", M, y);
  const linhasCat = lines.map((l) => { const k = byLine.get(l.id) ?? somaVazia(); return { l, k, over: soma(k) > l.amount }; });
  autoTable(doc, {
    startY: y + 8, margin: { left: M, right: M },
    head: [["Categoria", "Orçado", "Realizado", "Enviado", "Aguardando", "Planejado", "A pagar", "Saldo", "Uso"]],
    body: linhasCat.map(({ l, k }) => [l.category, brl(l.amount), brl(k.realizado), brl(k.enviado), brl(k.aguardando), brl(k.planejado), brl(aPagar(k)), brl(l.amount - soma(k)), l.amount ? `${Math.round((soma(k) / l.amount) * 100)}%` : "—"]),
    foot: [["Total", brl(budget), brl(tot.realizado), brl(tot.enviado), brl(tot.aguardando), brl(tot.planejado), brl(aPagar(tot)), brl(budget - soma(tot)), budget ? `${pct}%` : "—"]],
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 9 }, footStyles: { fillColor: [232, 237, 243], textColor: NAVY, fontSize: 9 }, styles: { fontSize: 9, cellPadding: 4 },
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, { halign: "right" as const }])),
    didParseCell: (d) => { if (d.section === "body" && linhasCat[d.row.index]?.over) { d.cell.styles.textColor = VERM; d.cell.styles.fontStyle = "bold"; } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;

  // lançamentos
  if (y > 470) { doc.addPage(); y = 50; }
  doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(...NAVY);
  doc.text("Lançamentos", M, y);
  const ord = [...expenses].sort((a, b) => (a.date ?? "9999") < (b.date ?? "9999") ? -1 : 1);
  autoTable(doc, {
    startY: y + 8, margin: { left: M, right: M },
    head: [["Prazo", "Descrição", "Categoria", "Responsáveis", "Valor", "Situação", "Urgência"]],
    body: ord.map((e) => [bd(e.date), e.description || "(sem descrição)", lines.find((l) => l.id === e.line_id)?.category ?? "", e.assignee_ids.map((id) => nomePessoa(pessoas.get(id))).filter(Boolean).join(", "), brl(e.amount), nomeStatus(e.status), nomeUrg(e.urgency)]),
    foot: [["", `${ord.length} ${ord.length === 1 ? "lançamento" : "lançamentos"}`, "", "Soma", brl(ord.reduce((a, e) => a + e.amount, 0)), "", ""]],
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 9 }, footStyles: { fillColor: [232, 237, 243], textColor: NAVY, fontSize: 9 }, styles: { fontSize: 9, cellPadding: 4 },
    columnStyles: { 4: { halign: "right" } },
    didParseCell: (d) => {
      if (d.section !== "body") return;
      const e = ord[d.row.index]!;
      if (d.column.index === 0 && prazoCritico(e, hoje)) { d.cell.styles.textColor = VERM; d.cell.styles.fontStyle = "bold"; }
      if (d.column.index === 5) d.cell.styles.textColor = hex(STATUS_FIN.find((s) => s.key === e.status)!.color);
      if (d.column.index === 6 && e.urgency) d.cell.styles.textColor = hex(URGENCIAS.find((u) => u.key === e.urgency)!.color);
    },
  });

  // rodapé
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
    doc.text(`${projeto.name} · ${bd(hoje)}`, M, doc.internal.pageSize.getHeight() - 18);
    doc.text(`Página ${i} de ${n}`, W - M, doc.internal.pageSize.getHeight() - 18, { align: "right" });
  }
  doc.save(`relatorio-financeiro-${slug(projeto.name)}-${hoje}.pdf`);
}
