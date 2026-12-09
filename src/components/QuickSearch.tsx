import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownRight, Search } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { STATUSES } from "../lib/types";
import { displayName } from "./ui";
import "./quick.css";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca rápida (Ctrl/Cmd+K). Por padrão pesquisa nas atividades do usuário; gerência pode ampliar para a equipe. */
export function QuickSearch({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const { tasks, me, seeAll, projectById, profileById } = useWorkspace();
  const [q, setQ] = useState("");
  const [team, setTeam] = useState(false);
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const base = tasks.filter((t) => team || !me || t.assignee_id === me.id || (!seeAll && t.created_by === me.id));
    const terms = norm(q).split(/\s+/).filter(Boolean);
    const hit = base
      .map((t) => {
        const hay = norm(`${t.title} ${projectById.get(t.project_id ?? "")?.name ?? ""} ${displayName(profileById.get(t.assignee_id ?? ""))} ${t.description} ${t.notes}`);
        const title = norm(t.title);
        if (!terms.every((x) => hay.includes(x))) return null;
        return { t, score: (terms.every((x) => title.includes(x)) ? 0 : 1) + (t.status === "done" ? 2 : 0) };
      })
      .filter((x): x is { t: (typeof tasks)[number]; score: number } => !!x)
      .sort((a, b) => a.score - b.score || (a.t.due_date ?? "￿").localeCompare(b.t.due_date ?? "￿"));
    return hit.slice(0, 30).map((x) => x.t);
  }, [tasks, q, team, me, seeAll, projectById, profileById]);

  useEffect(() => setSel(0), [q, team]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(".qs-it.on")?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const go = (id: string) => { onClose(); onPick(id); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === "Enter" && results[sel]) go(results[sel]!.id);
    else if (e.key === "Escape") onClose();
    else if (e.key === "Tab" && seeAll) { e.preventDefault(); setTeam((v) => !v); }
  };

  return (
    <div className="qs-scrim" onMouseDown={onClose}>
      <div className="qs" role="dialog" aria-label="Buscar atividades" onMouseDown={(e) => e.stopPropagation()}>
        <div className="qs-in">
          <Search size={17} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={team ? "Buscar em toda a equipe…" : "Buscar em minhas atividades…"} />
          {seeAll && (
            <button className={`qs-scope${team ? " on" : ""}`} onClick={() => setTeam((v) => !v)} title="Alternar escopo (Tab)">
              {team ? "Toda a equipe" : "Minhas"}
            </button>
          )}
        </div>
        <div className="qs-list" ref={list}>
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
                {team && <span className="muted qs-w">{displayName(profileById.get(t.assignee_id ?? "")).split(" ")[0]}</span>}
              </button>
            );
          })}
          {!results.length && <div className="qs-empty">{q ? "Nenhuma atividade encontrada." : "Nenhuma atividade ainda."}</div>}
        </div>
        <div className="qs-foot"><span>↑↓ navegar</span><span>Enter abrir</span>{seeAll && <span>Tab alterna minhas/equipe</span>}<span>Esc fechar</span></div>
      </div>
    </div>
  );
}
