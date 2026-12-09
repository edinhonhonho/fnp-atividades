import { useState } from "react";
import { Archive, ArchiveRestore, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { PROJECT_COLORS } from "../lib/types";
import "./dialog.css";

const COLORS = [...PROJECT_COLORS, "#103758"];

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const { projects, tasks, createProject, updateProject } = useWorkspace();
  const [name, setName] = useState("");
  const add = async () => {
    const n = name.trim();
    if (!n) return;
    const used = projects.map((p) => p.color);
    await createProject(n, COLORS.find((c) => !used.includes(c)) ?? COLORS[projects.length % COLORS.length]);
    setName("");
  };
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg" role="dialog" aria-label="Projetos">
        <div className="dlg-head">
          <h2>Projetos e frentes de atuação</h2>
          <button className="tool" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="dlg-body">
          {projects.map((p) => (
            <div key={p.id} className={`prj${p.archived ? " arch" : ""}`}>
              <div className="sw">
                {COLORS.map((c) => (
                  <button key={c} className={p.color === c ? "on" : ""} style={{ background: c }} onClick={() => updateProject(p.id, { color: c })} aria-label="Cor" />
                ))}
              </div>
              <input defaultValue={p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && updateProject(p.id, { name: e.target.value.trim() })} />
              <span className="muted n">{tasks.filter((t) => t.project_id === p.id).length} ativ.</span>
              <button className="tool" title={p.archived ? "Reativar" : "Arquivar"} onClick={() => updateProject(p.id, { archived: !p.archived })}>
                {p.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
              </button>
            </div>
          ))}
          <div className="prj-add">
            <input placeholder="Novo projeto…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
            <button className="btn-new" onClick={add}>Adicionar</button>
          </div>
          <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 0" }}>Projetos arquivados somem das opções, mas as atividades antigas continuam ligadas a eles.</p>
        </div>
      </div>
    </>
  );
}
