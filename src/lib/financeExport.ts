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

/** Relatório em PDF (paisagem): resumo, alertas de prazo, categorias e lançamentos. Visual limpo, em cartões e linhas finas. */
export async function pdfRelatorio({ projeto, lines, expenses, pessoas }: Dados, byLine: Map<string, Soma>, area: string, hoje: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40;
  const NAVY = hex("#103758"), VERM = hex("#c23b4e"), TXT = hex("#1f2a37"), CINZA = hex("#7b8794"), FUNDO = hex("#f3f5f8"), LINHA = hex("#e3e8ee");
  const tot = somaVazia();
  for (const e of expenses) tot[e.status] += e.amount;
  const budget = lines.reduce((a, l) => a + l.amount, 0);
  const pct = budget ? Math.round((soma(tot) / budget) * 100) : 0;
  const ultimoY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const espacado = (t: string) => t.toUpperCase().split("").join(String.fromCharCode(8202));

  // ---- cabeçalho
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 6, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...CINZA);
  doc.text(espacado("Relatório financeiro"), M, 40);
  doc.setFontSize(26); doc.setTextColor(...NAVY); doc.text(projeto.name, M, 68);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...CINZA);
  doc.text(`${area}`, W - M, 52, { align: "right" });
  doc.text(`Gerado em ${bd(hoje)}`, W - M, 66, { align: "right" });

  // ---- cartões de resumo
  const cards: { nome: string; v: number; c: string | null }[] = [
    { nome: "Orçamento", v: budget, c: null },
    { nome: "Realizado", v: tot.realizado, c: "#1c8846" },
    { nome: "Enviado para pagamento", v: tot.enviado, c: "#2563b0" },
    { nome: "Aguardando parceiros", v: tot.aguardando, c: "#8a5cc2" },
    { nome: "Planejado", v: tot.planejado, c: "#eeaf19" },
    { nome: "Não executado", v: budget - soma(tot), c: "#aeb8c4" },
  ];
  const gap = 8, cw = (W - 2 * M - gap * (cards.length - 1)) / cards.length, cy = 92, ch = 62;
  cards.forEach((c, i) => {
    const x = M + i * (cw + gap);
    const escuro = c.c === null;
    doc.setFillColor(...(escuro ? NAVY : FUNDO)); doc.roundedRect(x, cy, cw, ch, 8, 8, "F");
    if (c.c) { doc.setFillColor(...hex(c.c)); doc.circle(x + 14, cy + 17, 3, "F"); }
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...(escuro ? [190, 205, 220] as [number, number, number] : CINZA));
    doc.text(c.nome, x + (c.c ? 22 : 12), cy + 20);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...(escuro ? [255, 255, 255] as [number, number, number] : c.v < 0 ? VERM : TXT));
    doc.text(brl(c.v), x + 12, cy + 41);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...(escuro ? [190, 205, 220] as [number, number, number] : CINZA));
    doc.text(escuro ? `${lines.length} ${lines.length === 1 ? "categoria" : "categorias"}` : budget ? `${Math.round((c.v / budget) * 100)}% do orçamento` : "", x + 12, cy + 53);
  });

  // ---- barra de uso
  const by = cy + ch + 16, bw = W - 2 * M - 70, base = Math.max(budget, soma(tot), 1);
  doc.setFillColor(...LINHA); doc.roundedRect(M, by, bw, 8, 4, 4, "F");
  const seg: [string, number][] = [["#1c8846", tot.realizado], ["#2563b0", tot.enviado], ["#8a5cc2", tot.aguardando], ["#eeaf19", tot.planejado]];
  let x = M;
  seg.forEach(([c, v], i) => { if (v <= 0) return; const w = Math.max((v / base) * bw - 1.5, 2); doc.setFillColor(...hex(c)); doc.roundedRect(x, by, w, 8, i === 0 ? 4 : 1, i === 0 ? 4 : 1, "F"); x += w + 1.5; });
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...(pct > 100 ? VERM : NAVY));
  doc.text(`${pct}% comprometido`, W - M, by + 8, { align: "right" });

  // ---- tabelas (tema limpo: títulos em caixa alta, linhas finas)
  const tema = (colunas: Record<number, object> = {}, linhasDestaque?: (i: number) => boolean) => ({
    theme: "plain" as const,
    margin: { left: M, right: M, bottom: 34 },
    styles: { fontSize: 8.5, cellPadding: { top: 6, bottom: 6, left: 6, right: 6 }, textColor: TXT, lineWidth: 0 },
    headStyles: { fontSize: 7, fontStyle: "bold" as const, textColor: CINZA, cellPadding: { top: 4, bottom: 6, left: 6, right: 6 } },
    footStyles: { fontStyle: "bold" as const, textColor: NAVY, fillColor: FUNDO },
    columnStyles: colunas,
    didDrawCell: (d: { section: string; cell: { x: number; y: number; width: number; height: number }; row: { index: number } }) => {
      if (d.section === "foot") return;
      doc.setDrawColor(...(d.section === "head" ? hex("#c9d2dd") : LINHA)); doc.setLineWidth(d.section === "head" ? 0.8 : 0.5);
      doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      void linhasDestaque;
    },
  });
  const titulo = (t: string, y: number, extra = "") => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(t, M, y);
    const w = doc.getTextWidth(t);
    if (extra) { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...CINZA); doc.text(extra, M + w + 10, y); }
  };
  const caixa = (arr: string[]) => arr.map((h) => h.toUpperCase());
  const dot = (d: { cell: { x: number; y: number; height: number } }, c: string) => { doc.setFillColor(...hex(c)); doc.circle(d.cell.x + 9, d.cell.y + d.cell.height / 2, 2.6, "F"); };

  let y = by + 40;

  // prazos
  const criticos = expenses.filter((e) => prazoCritico(e, hoje)).sort((a, b) => (a.date! < b.date! ? -1 : 1));
  if (criticos.length) {
    titulo("Atenção aos prazos", y, `${criticos.length} ${criticos.length === 1 ? "lançamento" : "lançamentos"} até ${JANELA_PRAZO} dias ou vencidos`);
    autoTable(doc, {
      ...tema({ 4: { halign: "right" } }), startY: y + 8,
      head: [caixa(["Prazo", "Descrição", "Categoria", "Situação", "Valor"])],
      body: criticos.map((e) => [`${bd(e.date)}  ·  ${textoPrazo(diasAte(e.date!, hoje))}`, e.description || "(sem descrição)", lines.find((l) => l.id === e.line_id)?.category ?? "", nomeStatus(e.status), brl(e.amount)]),
      didParseCell: (d) => { if (d.section === "body" && d.column.index === 0) { d.cell.styles.textColor = diasAte(criticos[d.row.index]!.date!, hoje) < 0 ? VERM : hex("#b4670a"); d.cell.styles.fontStyle = "bold"; } },
    });
    y = ultimoY() + 28;
  }

  // categorias
  if (y > H - 190) { doc.addPage(); y = 50; }
  titulo("Orçamento por categoria", y);
  const linhasCat = lines.map((l) => { const k = byLine.get(l.id) ?? somaVazia(); return { l, k, over: soma(k) > l.amount }; });
  autoTable(doc, {
    ...tema(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, { halign: "right" as const }]))), startY: y + 8,
    head: [caixa(["Categoria", "Orçado", "Realizado", "Enviado", "Aguardando", "Planejado", "A pagar", "Saldo", "Uso"])],
    body: linhasCat.map(({ l, k }) => [l.category, brl(l.amount), brl(k.realizado), brl(k.enviado), brl(k.aguardando), brl(k.planejado), brl(aPagar(k)), brl(l.amount - soma(k)), l.amount ? `${Math.round((soma(k) / l.amount) * 100)}%` : "—"]),
    foot: [["Total", brl(budget), brl(tot.realizado), brl(tot.enviado), brl(tot.aguardando), brl(tot.planejado), brl(aPagar(tot)), brl(budget - soma(tot)), budget ? `${pct}%` : "—"]],
    didParseCell: (d) => {
      if (d.section === "body") {
        const r = linhasCat[d.row.index]!;
        if (d.column.index === 0) d.cell.styles.fontStyle = "bold";
        if (d.column.index === 7) d.cell.styles.fontStyle = "bold";
        if (r.over) d.cell.styles.textColor = VERM;
      }
      if (d.section === "foot" && d.column.index > 0) d.cell.styles.halign = "right";
    },
  });
  y = ultimoY() + 28;

  // lançamentos
  if (y > H - 150) { doc.addPage(); y = 50; }
  const ord = [...expenses].sort((a, b) => ((a.date ?? "9999") < (b.date ?? "9999") ? -1 : 1));
  titulo("Lançamentos", y, `${ord.length} ${ord.length === 1 ? "registro" : "registros"}`);
  autoTable(doc, {
    ...tema({ 4: { halign: "right" }, 5: { cellPadding: { top: 6, bottom: 6, left: 16, right: 6 } } }), startY: y + 8,
    head: [caixa(["Prazo", "Descrição", "Categoria", "Responsáveis", "Valor", "Situação", "Urgência"])],
    body: ord.map((e) => [bd(e.date), e.description || "(sem descrição)", lines.find((l) => l.id === e.line_id)?.category ?? "", e.assignee_ids.map((id) => nomePessoa(pessoas.get(id))).filter(Boolean).join(", "), brl(e.amount), nomeStatus(e.status), nomeUrg(e.urgency)]),
    foot: [["", "", "", "Soma", brl(ord.reduce((a, e) => a + e.amount, 0)), "", ""]],
    didParseCell: (d) => {
      if (d.section === "foot" && d.column.index === 4) d.cell.styles.halign = "right";
      if (d.section !== "body") return;
      const e = ord[d.row.index]!;
      if (d.column.index === 0 && prazoCritico(e, hoje)) { d.cell.styles.textColor = diasAte(e.date!, hoje) < 0 ? VERM : hex("#b4670a"); d.cell.styles.fontStyle = "bold"; }
      if (d.column.index === 1) d.cell.styles.fontStyle = "bold";
      if (d.column.index === 6 && e.urgency) { d.cell.styles.textColor = hex(URGENCIAS.find((u) => u.key === e.urgency)!.color); d.cell.styles.fontStyle = "bold"; }
    },
    didDrawCell: (d) => {
      if (d.section === "foot") return;
      doc.setDrawColor(...(d.section === "head" ? hex("#c9d2dd") : LINHA)); doc.setLineWidth(d.section === "head" ? 0.8 : 0.5);
      doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
      if (d.section === "body" && d.column.index === 5) dot(d, STATUS_FIN.find((s) => s.label === nomeStatus(ord[d.row.index]!.status))!.color);
    },
  });

  // ---- rodapé
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...CINZA);
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.5); doc.line(M, H - 28, W - M, H - 28);
    doc.text(`${projeto.name}  ·  ${area}`, M, H - 14);
    doc.text(`Página ${i} de ${n}`, W - M, H - 14, { align: "right" });
  }
  doc.save(`relatorio-financeiro-${slug(projeto.name)}-${hoje}.pdf`);
}
