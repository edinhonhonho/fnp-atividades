import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownRight, Search, Wallet } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { STATUSES } from "../lib/types";
import { STATUS_FIN, brl, useFinance } from "../lib/finance";
import { displayName } from "./ui";
import "./quick.css";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca global (Ctrl/Cmd+K): atividades e, para a gerência, lançamentos e categorias de Finanças. */
export function QuickSearch({ onPick, onFin, onClose }: { onPick: (id: string) => void; onFin: (projectId: string, expenseId: string | null) => void; onClose: () => void }) {
  const { tasks, me, seeAll, projects, projectById, profileById, toast } = useWorkspace();
  const ativos = useMemo(() => (seeAll ? projects.filter((p) => !p.archived) : []), [seeAll, projects]);
  const F = useFinance(ativos, toast);
  const [q, setQ] = useState("");
  const [team, setTeam] = useState(false);
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const base = tasks.filter((t) => team || !me || t.assignee_ids.includes(me.id) || (!seeAll && t.created_by === me.id));
    const terms = norm(q).split(/\s+/).filter(Boolean);
    const hit = base
      .map((t) => {
        const hay = norm(`${t.title} ${projectById.get(t.project_id ?? "")?.name ?? ""} ${t.assignee_ids.map((id) => displayName(profileById.get(id))).join(" ")} ${t.description} ${t.notes}`);
        const title = norm(t.title);
        if (!terms.every((x) => hay.includes(x))) return null;
        return { t, score: (terms.every((x) => title.includes(x)) ? 0 : 1) + (t.status === "done" ? 2 : 0) };
      })
      .filter((x): x is { t: (typeof tasks)[number]; score: number } => !!x)
      .sort((a, b) => a.score - b.score || (a.t.due_date ?? "￿").localeCompare(b.t.due_date ?? "￿"));
    return hit.slice(0, 30).map((x) => x.t);
  }, [tasks, q, team, me, seeAll, projectById, profileById]);

  const fin = useMemo(() => {
    const terms = norm(q).split(/\s+/).filter(Boolean);
    if (!seeAll || !terms.length) return [];
    const out: { key: string; kind: "lan" | "cat"; project: string; expense: string | null; title: string; sub: string; right: string; cor?: string }[] = [];
    const catNome = (id: string) => F.lines.find((l) => l.id === id)?.category ?? "";
    for (const e of F.expenses) {
      const quem = e.assignee_ids.map((id) => displayName(profileById.get(id))).join(" ");
      const st = STATUS_FIN.find((s) => s.key === e.status);
      const hay = norm(`${e.description} ${e.remarks} ${catNome(e.line_id)} ${quem} ${projectById.get(e.project_id)?.name ?? ""} ${st?.label ?? ""}`);
      if (terms.every((x) => hay.includes(x))) out.push({ key: e.id, kind: "lan", project: e.project_id, expense: e.id, title: e.description || "Sem descrição", sub: catNome(e.line_id), right: brl(e.amount), cor: st?.color });
    }
    for (const l of F.lines) {
      const hay = norm(`${l.category} ${projectById.get(l.project_id)?.name ?? ""}`);
      if (terms.every((x) => hay.includes(x))) out.push({ key: l.id, kind: "cat", project: l.project_id, expense: null, title: l.category, sub: "Categoria", right: brl(l.amount) });
    }
    return out.slice(0, 20);
  }, [q, seeAll, F.expenses, F.lines, profileById, projectById]);

  const total = results.length + fin.length;
  useEffect(() => setSel(0), [q, team]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(".qs-it.on")?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const go = (id: string) => { onClose(); onPick(id); };
  const goFin = (f: (typeof fin)[number]) => { onClose(); onFin(f.project, f.expense); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, total - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === "Enter" && sel < results.length && results[sel]) go(results[sel]!.id);
    else if (e.key === "Enter" && fin[sel - results.length]) goFin(fin[sel - results.length]!);
    else if (e.key === "Escape") onClose();
    else if (e.key === "Tab" && seeAll) { e.preventDefault(); setTeam((v) => !v); }
  };

  return (
    <div className="qs-scrim" onMouseDown={onClose}>
      <div className="qs" role="dialog" aria-label="Busca global" onMouseDown={(e) => e.stopPropagation()}>
        <div className="qs-in">
          <Search size={17} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={seeAll ? (team ? "Buscar atividades da equipe e finanças…" : "Buscar minhas atividades e finanças…") : "Buscar em minhas atividades…"} />
          {seeAll && (
            <button className={`qs-scope${team ? " on" : ""}`} onClick={() => setTeam((v) => !v)} title="Alternar escopo (Tab)">
              {team ? "Toda a equipe" : "Minhas"}
            </button>
          )}
        </div>
        <div className="qs-list" ref={list}>
          {results.length > 0 && fin.length > 0 && <div className="qs-sec">Atividades</div>}
          {results.map((t, i) => {
            const st = STATUSES.find((s) => s.key === t.status)!;
            const p = projectById.get(t.project_id ?? "");
            const pai = t.parent_id ? tasks.find((x) => x.id === t.parent_id) : null;
            return (
              <button key={t.id} className={`qs-it${i === sel ? " on" : ""}`} onMouseMove={() => setSel(i)} onClick={() => go(t.id)}>
                <span className="sdot" style={{ background: st.color }} title={st.label} />
                <span className="qs-t">
                  {pai && <CornerDownRight size={12} className="qs-up" />}
                  <span className={t.status === "done" ? "done" : ""}>{t.title || "Sem título"}</span>
                  {pai && <small>em {pai.title || "Sem título"}</small>}
                </span>
                {p && <span className="qs-p"><i style={{ background: p.color }} />{p.name}</span>}
                {team && <span className="muted qs-w">{t.assignee_ids.map((id) => displayName(profileById.get(id)).split(" ")[0]).join(", ")}</span>}
              </button>
            );
          })}
          {fin.length > 0 && <div className="qs-sec">Finanças</div>}
          {fin.map((f, j) => {
            const i = results.length + j;
            const p = projectById.get(f.project);
            return (
              <button key={f.key} className={`qs-it${i === sel ? " on" : ""}`} onMouseMove={() => setSel(i)} onClick={() => goFin(f)}>
                {f.kind === "lan" ? <span className="sdot" style={{ background: f.cor }} /> : <Wallet size={13} className="qs-up" />}
                <span className="qs-t"><span>{f.title}</span>{f.sub && <small>{f.sub}</small>}</span>
                <span className="muted qs-w">{f.right}</span>
                {p && <span className="qs-p"><i style={{ background: p.color }} />{p.name}</span>}
              </button>
            );
          })}
          {!total && <div className="qs-empty">{q ? "Nada encontrado." : "Digite para buscar em atividades" + (seeAll ? " e finanças." : ".")}</div>}
        </div>
        <div className="qs-foot"><span>↑↓ navegar</span><span>Enter abrir</span>{seeAll && <span>Tab alterna minhas/equipe</span>}<span>Esc fechar</span></div>
      </div>
    </div>
  );
}
