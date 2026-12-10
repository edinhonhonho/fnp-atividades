import { X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import type { Role } from "../lib/types";
import { Avatar, displayName } from "./ui";
import "./dialog.css";

export const ROLE_LABEL: Record<Role, string> = { membro: "Membro da equipe", gerente: "Gerente", coordenador: "Coordenador(a)", admin: "Administrador(a)" };
const ROLE_HELP: Record<Role, string> = {
  membro: "Vê e edita apenas as atividades em que é responsável.",
  gerente: "Vê as atividades de toda a equipe, o responsável de cada uma e a Gestão.",
  coordenador: "Mesma visão geral do gerente: atividades de todos, responsável e Gestão.",
  admin: "Visão geral da equipe e, além disso, define a função de cada pessoa.",
};

export function SettingsDialog({ onClose, onProjects }: { onClose: () => void; onProjects: () => void }) {
  const { me, profiles, updateProfile } = useWorkspace();
  const isAdmin = !me || me.role === "admin";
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
          <div className="set-sec">Sua função</div>
          <p className="set-me"><b>{ROLE_LABEL[me?.role ?? "membro"]}</b><br /><span className="muted">{ROLE_HELP[me?.role ?? "membro"]}</span></p>

          {me?.role !== "membro" && (
            <>
              <div className="set-sec">Projetos</div>
              <p className="muted set-note">Crie, renomeie, mude a cor ou arquive os projetos da gerência. Eles servem de filtro nas atividades e de base para as finanças.</p>
              <button className="btn-new" style={{ position: "static" }} onClick={onProjects}>Gerenciar projetos</button>
            </>
          )}

          {isAdmin ? (
            <>
              <div className="set-sec">Função de cada pessoa</div>
              <p className="muted set-note">Gerentes, coordenadores e administradores enxergam o responsável e as atividades de todos. Quem é “Membro” só enxerga o que é seu.</p>
              {team.map((p) => (
                <div key={p.id} className="set-row">
                  <Avatar p={p} size={26} />
                  <div className="set-nm">{displayName(p)}<small>{p.email}</small></div>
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
                </div>
              ))}
            </>
          ) : (
            <p className="muted set-note">A função de cada pessoa é definida por quem administra o sistema. Se a sua precisa mudar, fale com essa pessoa.</p>
          )}
        </div>
      </div>
    </>
  );
}
