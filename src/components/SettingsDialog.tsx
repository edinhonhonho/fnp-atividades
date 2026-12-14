import { useEffect, useState } from "react";
import { FolderKanban, Search, Users, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, isGestor, type Area, type Role } from "../lib/types";
import { Avatar, displayName } from "./ui";
import { ProjectsPanel } from "./ProjectsDialog";
import "./dialog.css";

export const ROLE_LABEL: Record<Role, string> = { membro: "Membro", gerente: "Gerente", coordenador: "Coordenador(a)", admin: "Administrador(a)" };
const ROLE_HELP: Record<Role, string> = {
  membro: "Vê e edita tudo da sua gerência, como todo mundo.",
  gerente: "Indica a gerência das pessoas e gerencia os projetos.",
  coordenador: "Indica a gerência das pessoas e gerencia os projetos.",
  admin: "Também define quem é gerente ou coordenador.",
};

export type SettingsTab = "projetos" | "membros";

function MembersPanel() {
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
  const short = (a: Area | null) => AREAS.find((x) => x.key === a)?.short;
  const nDe = (a: Area) => team.filter((p) => p.gerencia === a || (!p.gerencia && isGestor(p))).length;

  return (
    <div className="pnl">
      <div className="pp-tools">
        <label className="pp-search"><Search size={14} /><input placeholder="Buscar por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="seg">
          <button className={f === "todos" ? "on" : ""} onClick={() => setF("todos")}>Todos <i>{team.length}</i></button>
          <button className={f === "aguardando" ? "on" : ""} onClick={() => setF("aguardando")}>Aguardando <i className={nAguarda ? "warn" : ""}>{nAguarda}</i></button>
          {AREAS.map((a) => <button key={a.key} className={f === a.key ? "on" : ""} onClick={() => setF(a.key)}>{a.short} <i>{nDe(a.key)}</i></button>)}
        </div>
      </div>

      <div className="pp-table">
        <div className="pp-th"><span>Pessoa</span><span>Gerência</span><span>Função</span></div>
        {lista.length === 0 && <div className="pnl-vazio"><Users size={22} /><b>Ninguém encontrado</b><span>Tente outro nome ou limpe o filtro.</span></div>}
        {lista.map((p) => (
          <div key={p.id} className={`pp${aguarda(p) ? " wait" : ""}`}>
            <div className="pp-who">
              <Avatar p={p} size={34} />
              <div className="pp-nm">
                <b>{displayName(p)}{p.id === me?.id ? <span className="pp-you">você</span> : null}</b>
                <small>{p.email}</small>
              </div>
            </div>
            <div>
              {gestor ? (
                <select value={p.gerencia ?? ""} onChange={(e) => void updateProfile(p.id, { gerencia: (e.target.value || null) as Area | null })} aria-label="Gerência">
                  <option value="">{isGestor(p) ? "Todas as gerências" : "Sem gerência"}</option>
                  {AREAS.map((a) => <option key={a.key} value={a.key}>{a.short}</option>)}
                </select>
              ) : aguarda(p) ? <span className="pp-chip">Aguardando</span> : <span>{short(p.gerencia) ?? "Todas as gerências"}</span>}
              {gestor && aguarda(p) && <span className="pp-chip">Aguardando gerência</span>}
            </div>
            <div>
              {isAdmin ? (
                <select value={p.role} aria-label="Função" onChange={async (e) => {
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
              ) : <span className={`pp-role${isGestor(p) ? " g" : ""}`}>{ROLE_LABEL[p.role]}</span>}
            </div>
          </div>
        ))}
      </div>
      {!gestor && <p className="muted pnl-note">A gerência de cada pessoa é indicada por gerentes e coordenadores. Se a sua precisa mudar, fale com eles.</p>}
    </div>
  );
}

export function SettingsDialog({ onClose, tab: inicial = "projetos" }: { onClose: () => void; tab?: SettingsTab }) {
  const { me, projects, profiles } = useWorkspace();
  const [tab, setTab] = useState<SettingsTab>(inicial);
  const nAguarda = profiles.filter((p) => p.active && !p.gerencia && !isGestor(p)).length;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  const titulo = tab === "projetos" ? "Projetos" : "Membros";
  const sub = tab === "projetos"
    ? "Servem de filtro nas atividades e de base para as finanças. Mover um projeto de gerência leva junto as atividades e as finanças dele."
    : "Todo mundo tem o mesmo nível: vê e edita tudo da própria gerência. Quem ainda não tem gerência não vê nada até ser indicada." + (me?.role === "admin" ? " Como administrador, você também define quem é gerente ou coordenador." : "");
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg set" role="dialog" aria-label="Configurações">
        <aside className="set-side">
          <h2>Configurações</h2>
          <button className={`set-tab${tab === "projetos" ? " on" : ""}`} onClick={() => setTab("projetos")}>
            <FolderKanban size={16} /> Projetos <span className="set-n">{projects.filter((p) => !p.archived).length}</span>
          </button>
          <button className={`set-tab${tab === "membros" ? " on" : ""}`} onClick={() => setTab("membros")}>
            <Users size={16} /> Membros {nAguarda > 0 && isGestor(me) ? <span className="set-n warn">{nAguarda}</span> : <span className="set-n">{profiles.filter((p) => p.active).length}</span>}
          </button>
          <div className="set-me2">
            <Avatar p={me} size={30} />
            <div><b>{displayName(me)}</b><small>{ROLE_LABEL[me?.role ?? "membro"]}{me?.gerencia ? ` · ${AREAS.find((x) => x.key === me.gerencia)?.short}` : ""}</small></div>
          </div>
          <p className="set-help">{ROLE_HELP[me?.role ?? "membro"]}</p>
        </aside>
        <section className="set-main">
          <header>
            <div>
              <h3>{titulo}</h3>
              <p className="muted">{sub}</p>
            </div>
            <button className="tool" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
          </header>
          <div className="set-scroll">{tab === "projetos" ? <ProjectsPanel /> : <MembersPanel />}</div>
        </section>
      </div>
    </>
  );
}
