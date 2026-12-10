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
  const cab = ["Projeto", "Categoria", "Descrição", "Prazo", "Responsáveis", "Valor (R$)", "Situação", "Urgência", "Observações"];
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
        e.remarks,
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

async function carregarFontes(doc: import("jspdf").jsPDF) {
  try {
    const base = async (url: string) => {
      const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const [xb, b] = await Promise.all([base("/fonts/Nunito-ExtraBold.ttf"), base("/fonts/Nunito-Bold.ttf")]);
    doc.addFileToVFS("Nunito-ExtraBold.ttf", xb); doc.addFont("Nunito-ExtraBold.ttf", "Nunito", "extrabold", undefined, "Identity-H");
    doc.addFileToVFS("Nunito-Bold.ttf", b); doc.addFont("Nunito-Bold.ttf", "Nunito", "bold", undefined, "Identity-H");
    return true;
  } catch { return false; }
}

/** Relatório em PDF (paisagem): só o resumo (KPIs e barra) e o orçamento por categoria. */
export async function pdfRelatorio({ projeto, lines, expenses }: Dados, byLine: Map<string, Soma>, area: string, hoje: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const nunito = await carregarFontes(doc);
  const titulo = (peso: "extrabold" | "bold") => (nunito ? doc.setFont("Nunito", peso) : doc.setFont("helvetica", "bold"));
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40;
  const NAVY = hex("#103758"), VERM = hex("#c23b4e"), TXT = hex("#1f2a37"), CINZA = hex("#7b8794"), FUNDO = hex("#f3f5f8"), LINHA = hex("#e3e8ee");
  const tot = somaVazia();
  for (const e of expenses) tot[e.status] += e.amount;
  const budget = lines.reduce((a, l) => a + l.amount, 0);
  const pct = budget ? Math.round((soma(tot) / budget) * 100) : 0;
  const agora = new Date();
  const dataLonga = agora.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  // ---- cabeçalho
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 6, "F");
  titulo("extrabold"); doc.setFontSize(30); doc.setTextColor(...NAVY); doc.text("Relatório Financeiro", M, 60);
  titulo("bold"); doc.setFontSize(13); doc.setTextColor(...hex("#2563b0")); doc.text(projeto.name, M, 80);
  const wNome = doc.getTextWidth(projeto.name);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...CINZA); doc.text(`  ·  ${area}`, M + wNome, 80);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...CINZA); doc.text("GERADO EM", W - M, 44, { align: "right" });
  titulo("bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(dataLonga, W - M, 60, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...CINZA); doc.text(`às ${hora}`, W - M, 74, { align: "right" });

  // ---- cartões de resumo
  const cards: { nome: string; v: number; c: string | null }[] = [
    { nome: "Orçamento", v: budget, c: null },
    { nome: "Realizado", v: tot.realizado, c: "#1c8846" },
    { nome: "Enviado para pagamento", v: tot.enviado, c: "#2563b0" },
    { nome: "Aguardando parceiros", v: tot.aguardando, c: "#8a5cc2" },
    { nome: "Planejado", v: tot.planejado, c: "#eeaf19" },
    { nome: "Não executado", v: budget - soma(tot), c: "#aeb8c4" },
  ];
  const gap = 8, cw = (W - 2 * M - gap * (cards.length - 1)) / cards.length, cy = 104, ch = 64;
  cards.forEach((c, i) => {
    const x = M + i * (cw + gap);
    const escuro = c.c === null;
    doc.setFillColor(...(escuro ? NAVY : FUNDO)); doc.roundedRect(x, cy, cw, ch, 8, 8, "F");
    if (c.c) { doc.setFillColor(...hex(c.c)); doc.circle(x + 14, cy + 17, 3, "F"); }
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...(escuro ? [190, 205, 220] as [number, number, number] : CINZA));
    doc.text(c.nome, x + (c.c ? 22 : 12), cy + 20);
    titulo("bold"); doc.setFontSize(14); doc.setTextColor(...(escuro ? [255, 255, 255] as [number, number, number] : c.v < 0 ? VERM : TXT));
    doc.text(brl(c.v), x + 12, cy + 42);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...(escuro ? [190, 205, 220] as [number, number, number] : CINZA));
    doc.text(escuro ? `${lines.length} ${lines.length === 1 ? "categoria" : "categorias"}` : budget ? `${Math.round((c.v / budget) * 100)}% do orçamento` : "", x + 12, cy + 55);
  });

  // ---- barra de uso
  const by = cy + ch + 20, bh = 14, base = Math.max(budget, soma(tot), 1), bw = W - 2 * M;
  doc.setFillColor(...LINHA); doc.roundedRect(M, by, bw, bh, bh / 2, bh / 2, "F");
  const seg: [string, number][] = [["#1c8846", tot.realizado], ["#2563b0", tot.enviado], ["#8a5cc2", tot.aguardando], ["#eeaf19", tot.planejado]];
  const usados = seg.filter(([, v]) => v > 0);
  let x = M;
  usados.forEach(([c, v], i) => {
    const w = Math.max((v / base) * bw - (i < usados.length - 1 ? 2 : 0), 3);
    doc.setFillColor(...hex(c));
    if (i === 0) { doc.roundedRect(x, by, w, bh, bh / 2, bh / 2, "F"); doc.rect(x + w / 2, by, w / 2, bh, "F"); }
    else if (i === usados.length - 1 && soma(tot) >= base) { doc.roundedRect(x, by, w, bh, bh / 2, bh / 2, "F"); doc.rect(x, by, w / 2, bh, "F"); }
    else doc.rect(x, by, w, bh, "F");
    x += w + 2;
  });
  titulo("bold"); doc.setFontSize(11); doc.setTextColor(...(pct > 100 ? VERM : NAVY));
  doc.text(`${pct}% do orçamento comprometido`, M, by + bh + 18);

  // ---- orçamento por categoria
  let y = by + bh + 52;
  titulo("bold"); doc.setFontSize(14); doc.setTextColor(...NAVY); doc.text("Orçamento por categoria", M, y);
  const linhasCat = lines.map((l) => { const k = byLine.get(l.id) ?? somaVazia(); return { l, k, over: soma(k) > l.amount }; });
  const hair = (d: { section: string; cell: { x: number; y: number; width: number; height: number } }) => {
    if (d.section === "foot") return;
    doc.setDrawColor(...(d.section === "head" ? hex("#c9d2dd") : LINHA)); doc.setLineWidth(d.section === "head" ? 0.8 : 0.5);
    doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
  };
  autoTable(doc, {
    theme: "plain", margin: { left: M, right: M, bottom: 34 }, startY: y + 10,
    styles: { fontSize: 9.5, cellPadding: { top: 8, bottom: 8, left: 8, right: 8 }, textColor: TXT, lineWidth: 0 },
    headStyles: { fontSize: 7.5, fontStyle: "bold", textColor: CINZA, cellPadding: { top: 5, bottom: 7, left: 8, right: 8 } },
    footStyles: { fontStyle: "bold", textColor: NAVY, fillColor: FUNDO },
    columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [i, { halign: "right" as const }])),
    head: [["CATEGORIA", "ORÇADO", "REALIZADO", "PLANEJADO", "A PAGAR", "SALDO", "USO"]],
    body: linhasCat.map(({ l, k }) => [l.category, brl(l.amount), brl(k.realizado), brl(k.planejado), brl(aPagar(k)), brl(l.amount - soma(k)), l.amount ? `${Math.round((soma(k) / l.amount) * 100)}%` : "—"]),
    foot: [["Total", brl(budget), brl(tot.realizado), brl(tot.planejado), brl(aPagar(tot)), brl(budget - soma(tot)), budget ? `${pct}%` : "—"]],
    didParseCell: (d) => {
      if (d.section === "body") {
        const r = linhasCat[d.row.index]!;
        if (d.column.index === 0 || d.column.index === 5) d.cell.styles.fontStyle = "bold";
        if (r.over) d.cell.styles.textColor = VERM;
      }
      if (d.section === "foot" && d.column.index > 0) d.cell.styles.halign = "right";
    },
    didDrawCell: hair,
  });

  // ---- rodapé
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...CINZA);
    doc.setDrawColor(...LINHA); doc.setLineWidth(0.5); doc.line(M, H - 28, W - M, H - 28);
    doc.text(`${projeto.name}  ·  ${area}  ·  gerado em ${dataLonga}, às ${hora}`, M, H - 14);
    if (n > 1) doc.text(`Página ${i} de ${n}`, W - M, H - 14, { align: "right" });
  }
  doc.save(`relatorio-financeiro-${slug(projeto.name)}-${hoje}.pdf`);
}
