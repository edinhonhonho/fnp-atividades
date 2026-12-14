import { X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, isGestor, type Area, type Role } from "../lib/types";
import { Avatar, displayName } from "./ui";
import "./dialog.css";

export const ROLE_LABEL: Record<Role, string> = { membro: "Membro da equipe", gerente: "Gerente", coordenador: "Coordenador(a)", admin: "Administrador(a)" };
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
  const team = [...profiles].filter((p) => p.active).sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR"));
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg" role="dialog" aria-label="Configurações">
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
              <p className="muted set-note">Crie, renomeie, mude a cor ou arquive os projetos da gerência. Eles servem de filtro nas atividades e de base para as finanças.</p>
              <button className="btn-new" style={{ position: "static" }} onClick={onProjects}>Gerenciar projetos</button>
            </>
          )}

          {gestor ? (
            <>
              <div className="set-sec">Pessoas e gerências</div>
              <p className="muted set-note">Todo mundo tem o mesmo nível de acesso. Quem tem gerência indicada vê só as atividades e finanças dela; quem ainda não tem não vê nada até você indicar.{isAdmin ? " Como administrador, você também define quem é gerente ou coordenador." : ""}</p>
              {team.map((p) => (
                <div key={p.id} className="set-row">
                  <Avatar p={p} size={26} />
                  <div className="set-nm">{displayName(p)}<small>{p.email}{!p.gerencia && !isGestor(p) ? " · aguardando gerência" : ""}</small></div>
                  <select value={p.gerencia ?? ""} onChange={(e) => void updateProfile(p.id, { gerencia: (e.target.value || null) as Area | null })} aria-label="Gerência">
                    <option value="">{isGestor(p) ? "Todas as gerências" : "Sem gerência"}</option>
                    {AREAS.map((a) => <option key={a.key} value={a.key}>{a.short}</option>)}
                  </select>
                  {isAdmin ? (
                    <select value={p.role} onChange={async (e) => {
                      const role = e.target.value as Role;
                      if (p.id === me?.id) {
                        if (role !== "admin" && !team.some((x) => x.id !== p.id && x.role === "admin") && !confirm("Você é o único administrador. Se mudar a sua, ninguém mais poderá alterar funções até que alguém seja promovido pelo banco. Continuar?")) return;
                        if (role !== "admin" && !confirm(`Mudar a sua função para “${ROLE_LABEL[role]}”? Você perde o acesso a esta tela.`)) return;
                        await updateProfile(p.id, { role });
                        setTimeout(() => location.reload(), 600);
                      } else void updateProfile(p.id, { role });
                    }} aria-label="Função">
                      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  ) : <span className="muted set-role">{ROLE_LABEL[p.role]}</span>}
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
