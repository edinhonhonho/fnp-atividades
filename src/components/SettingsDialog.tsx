import { useState } from "react";
import { Search, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, isGestor, type Area, type Role } from "../lib/types";
import { Avatar, displayName } from "./ui";
import "./dialog.css";

export const ROLE_LABEL: Record<Role, string> = { membro: "Membro", gerente: "Gerente", coordenador: "Coordenador(a)", admin: "Administrador(a)" };
const ROLE_HELP: Record<Role, string> = {
  membro: "Vê e edita tudo da sua gerência, como todo mundo.",
  gerente: "Além disso, indica a gerência de cada pessoa e gerencia os projetos.",
  coordenador: "Além disso, indica a gerência de cada pessoa e gerencia os projetos.",
  admin: "Além disso, define quem é gerente ou coordenador.",
};

export function SettingsDialog({ onClose, onProjects }: { onClose: () => void; onProjects: () => void }) {
  const { me, profiles, updateProfile } = useWorkspace();
  const isAdmin = !me || me.role === "admin";
  const gestor = !me || isGestor(me);
  const [q, setQ] = useState("");
  const [f, setF] = useState<"todos" | "aguardando" | Area>("todos");
  const team = [...profiles].filter((p) => p.active).sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR"));
  const aguarda = (p: (typeof team)[number]) => !p.gerencia && !isGestor(p);
  const nAguarda = team.filter(aguarda).length;
  const lista = team
    .filter((p) => (f === "todos" ? true : f === "aguardando" ? aguarda(p) : p.gerencia === f || (!p.gerencia && isGestor(p))))
    .filter((p) => !q.trim() || `${displayName(p)} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(aguarda(b)) - Number(aguarda(a)));
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg dlg-wide" role="dialog" aria-label="Configurações">
        <div className="dlg-head">
          <h2>Configurações</h2>
          <button className="tool" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="dlg-body">
          <div className="set-sec">Você</div>
          <p className="set-me"><b>{ROLE_LABEL[me?.role ?? "membro"]}</b>{me?.gerencia ? <> · {AREAS.find((x) => x.key === me.gerencia)?.short}</> : null}<br /><span className="muted">{ROLE_HELP[me?.role ?? "membro"]}</span></p>

          {gestor && (
            <>
              <div className="set-sec">Projetos</div>
              <p className="muted set-note">Crie, renomeie, mude a cor, a gerência ou arquive os projetos. Eles servem de filtro nas atividades e de base para as finanças.</p>
              <button className="btn-new" style={{ position: "static" }} onClick={onProjects}>Gerenciar projetos</button>
            </>
          )}

          {gestor ? (
            <>
              <div className="set-sec">Pessoas · {team.length}</div>
              <p className="muted set-note">Todo mundo tem o mesmo nível: vê e edita tudo da própria gerência. Quem ainda não tem gerência não vê nada até você indicar.{isAdmin ? " Como administrador, você também define quem é gerente ou coordenador." : ""}</p>
              <div className="pp-tools">
                <label className="pp-search"><Search size={14} /><input placeholder="Buscar pessoa…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
                <div className="seg">
                  <button className={f === "todos" ? "on" : ""} onClick={() => setF("todos")}>Todos</button>
                  <button className={f === "aguardando" ? "on" : ""} onClick={() => setF("aguardando")}>Aguardando{nAguarda ? ` (${nAguarda})` : ""}</button>
                  {AREAS.map((a) => <button key={a.key} className={f === a.key ? "on" : ""} onClick={() => setF(a.key)}>{a.short}</button>)}
                </div>
              </div>
              {lista.length === 0 && <p className="muted set-note" style={{ padding: "14px 0" }}>Ninguém encontrado.</p>}
              {lista.map((p) => (
                <div key={p.id} className={`pp${aguarda(p) ? " wait" : ""}`}>
                  <Avatar p={p} size={34} />
                  <div className="pp-nm">
                    <b>{displayName(p)}{p.id === me?.id ? <span className="pp-you">você</span> : null}</b>
                    <small>{p.email}</small>
                  </div>
                  {aguarda(p) && <span className="pp-chip">Aguardando gerência</span>}
                  <label className="pp-f">
                    <span>Gerência</span>
                    <select value={p.gerencia ?? ""} onChange={(e) => void updateProfile(p.id, { gerencia: (e.target.value || null) as Area | null })}>
                      <option value="">{isGestor(p) ? "Todas" : "Sem gerência"}</option>
                      {AREAS.map((a) => <option key={a.key} value={a.key}>{a.short}</option>)}
                    </select>
                  </label>
                  <label className="pp-f">
                    <span>Função</span>
                    {isAdmin ? (
                      <select value={p.role} onChange={async (e) => {
                        const role = e.target.value as Role;
                        if (p.id === me?.id) {
                          if (role !== "admin" && !team.some((x) => x.id !== p.id && x.role === "admin") && !confirm("Você é o único administrador. Se mudar a sua, ninguém mais poderá alterar funções até que alguém seja promovido pelo banco. Continuar?")) return;
                          if (role !== "admin" && !confirm(`Mudar a sua função para “${ROLE_LABEL[role]}”? Você perde o acesso a esta tela.`)) return;
                          await updateProfile(p.id, { role });
                          setTimeout(() => location.reload(), 600);
                        } else void updateProfile(p.id, { role });
                      }}>
                        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    ) : <em>{ROLE_LABEL[p.role]}</em>}
                  </label>
                </div>
              ))}
            </>
          ) : (
            <p className="muted set-note">A gerência de cada pessoa é indicada por gerentes e coordenadores. Se a sua precisa mudar, fale com eles.</p>
          )}
        </div>
      </div>
    </>
  );
}
