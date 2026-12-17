import { useEffect, useState } from "react";
import { FolderKanban, Pencil, Search, Users, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, isGestor, type Area, type Profile, type Role } from "../lib/types";
import { Avatar, Popover, displayName, usePop } from "./ui";
import { ProjectsPanel } from "./ProjectsDialog";
import { Select } from "./Select";
import "./dialog.css";

export const ROLE_LABEL: Record<Role, string> = { membro: "Membro", gerente: "Gerente", coordenador: "Coordenador(a)" };
const ROLE_HELP: Record<Role, string> = {
  membro: "Vê e edita tudo da sua gerência, como todo mundo.",
  gerente: "Indica a gerência das pessoas e gerencia os projetos.",
  coordenador: "Indica a gerência das pessoas e gerencia os projetos.",
};

export type SettingsTab = "projetos" | "membros";

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`sw-t${on ? " on" : ""}`} onClick={() => onChange(!on)}><i /></button>;
}

/** Editor de alocação planejada: % da dedicação da pessoa em cada projeto. */
function AllocCell({ person, editable }: { person: Profile; editable: boolean }) {
  const { allProjects, updateProfile } = useWorkspace();
  const pop = usePop();
  const aloc = person.allocation ?? {};
  const lista = allProjects.filter((p) => !p.archived && (!person.gerencia || p.area === person.gerencia));
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const abrir = (e: { currentTarget: HTMLElement }) => {
    setRascunho(Object.fromEntries(lista.map((p) => [p.id, aloc[p.id] ? String(aloc[p.id]) : ""])));
    pop.open(e);
  };
  const num = (v: string) => Math.max(0, Math.min(100, Math.round(Number(v.replace(",", ".")) || 0)));
  const total = lista.reduce((s, p) => s + num(rascunho[p.id] ?? ""), 0);
  const salvar = () => {
    const novo: Record<string, number> = {};
    for (const p of lista) if (num(rascunho[p.id] ?? "") > 0) novo[p.id] = num(rascunho[p.id]!);
    // preserva alocações de projetos que não estão na lista (outra gerência)
    for (const [k, v] of Object.entries(aloc)) if (!lista.some((p) => p.id === k) && v > 0) novo[k] = v;
    void updateProfile(person.id, { allocation: novo });
    pop.close();
  };
  const itens = allProjects.filter((p) => aloc[p.id] > 0);
  const soma = itens.reduce((s, p) => s + aloc[p.id]!, 0);
  return (
    <>
      <button className="aloc-btn" disabled={!editable} onClick={abrir} title={editable ? "Definir alocação por projeto" : undefined}>
        <span className="aloc-in">
          {itens.length === 0 ? (
            <span className="ph">{editable ? "Definir" : "—"}</span>
          ) : (
            <>
              <span className="aloc-bar">{itens.map((p) => <i key={p.id} style={{ width: `${(aloc[p.id]! / Math.max(soma, 100)) * 100}%`, background: p.color }} />)}</span>
              <small>{itens.slice(0, 2).map((p) => `${aloc[p.id]}% ${p.name}`).join(" · ")}{itens.length > 2 ? ` +${itens.length - 2}` : ""}</small>
            </>
          )}
        </span>
        {editable && <Pencil size={13} className="aloc-ed" aria-hidden />}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={300}>
          <div className="aloc-pop">
            <b>Alocação de {displayName(person).split(" ")[0]}</b>
            <p className="muted">Quanto da dedicação vai para cada projeto.</p>
            {lista.length === 0 && <p className="muted">Nenhum projeto disponível.</p>}
            {lista.map((p) => (
              <label key={p.id} className="aloc-row">
                <i style={{ background: p.color }} />
                <span>{p.name}</span>
                <input inputMode="numeric" placeholder="0" value={rascunho[p.id] ?? ""} onChange={(e) => setRascunho({ ...rascunho, [p.id]: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })} onKeyDown={(e) => e.key === "Enter" && salvar()} />
                <em>%</em>
              </label>
            ))}
            <div className={`aloc-tot${total === 100 ? " ok" : total > 100 ? " bad" : ""}`}>
              <span>Total</span><b>{total}%</b>
              <small>{total === 100 ? "Fechado" : total > 100 ? "Passou de 100%" : total === 0 ? "" : `Faltam ${100 - total}%`}</small>
            </div>
            <div className="aloc-act">
              <button className="aloc-cancel" onClick={pop.close}>Cancelar</button>
              <button className="aloc-save" onClick={salvar}>Salvar</button>
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

function MembersPanel() {
  const { me, profiles, updateProfile } = useWorkspace();
  const isAdmin = !me || !!me.is_admin;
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
  const filtros: { k: "todos" | "aguardando" | Area; l: string; n: number; warn?: boolean }[] = [
    { k: "todos", l: "Todos", n: team.length },
    ...AREAS.map((a) => ({ k: a.key as Area, l: a.short, n: nDe(a.key) })),
    { k: "aguardando", l: "Sem gerência", n: nAguarda, warn: nAguarda > 0 },
  ];
  const optsGer = (p: (typeof team)[number]) => [
    { value: "", label: isGestor(p) ? "Todas as gerências" : "Sem gerência", hint: isGestor(p) ? "Vê Mobilidade e Meio Ambiente" : "Não vê nada até indicar" },
    ...AREAS.map((a) => ({ value: a.key as string, label: a.short, hint: "Vê só atividades e finanças desta gerência" })),
  ];
  const optsFun = (Object.keys(ROLE_LABEL) as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r], hint: ROLE_HELP[r] }));

  return (
    <div className="pnl">
      <label className="pp-search"><Search size={14} /><input placeholder="Buscar por nome ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chips">
        {filtros.map((x) => (
          <button key={x.k} className={`chip${f === x.k ? " on" : ""}${x.warn ? " warn" : ""}`} onClick={() => setF(x.k)}>
            {x.l}<span>{x.n}</span>
          </button>
        ))}
      </div>

      <div className="mc-list">
        {lista.length === 0 && <div className="pnl-vazio"><Users size={22} /><b>Ninguém encontrado</b><span>Tente outro nome ou limpe o filtro.</span></div>}
        {lista.map((p) => (
          <div key={p.id} className={`mc${aguarda(p) ? " wait" : ""}`}>
            <div className="mc-top">
              <Avatar p={p} size={34} />
              <div className="pp-nm">
                <b>{displayName(p)}{p.id === me?.id ? <span className="pp-you">você</span> : null}</b>
                <small>{p.email}</small>
              </div>
              {isAdmin && (
                <label className="mc-adm">
                  <span>Administrador</span>
                  <Switch on={p.is_admin} label="Administrador" onChange={async (v) => {
                    if (p.id === me?.id && !v) {
                      if (!team.some((x) => x.id !== p.id && x.is_admin) && !confirm("Você é o único administrador. Se deixar de ser, ninguém mais poderá alterar funções até que alguém seja promovido pelo banco. Continuar?")) return;
                      if (!confirm("Deixar de ser administrador? Você perde o acesso a estas opções.")) return;
                      await updateProfile(p.id, { is_admin: false });
                      setTimeout(() => location.reload(), 600);
                    } else void updateProfile(p.id, { is_admin: v });
                  }} />
                </label>
              )}
            </div>
            <div className="mc-fields">
              <div>
                <span className="mc-lb">Gerência</span>
                {gestor
                  ? <Select value={p.gerencia ?? ""} options={optsGer(p)} onChange={(v) => void updateProfile(p.id, { gerencia: (v || null) as Area | null })} className={aguarda(p) ? "warn" : ""} />
                  : <span>{short(p.gerencia) ?? "Todas as gerências"}</span>}
              </div>
              <div>
                <span className="mc-lb">Função</span>
                {isAdmin
                  ? <Select value={p.role} options={optsFun} onChange={(v) => void updateProfile(p.id, { role: v as Role })} />
                  : <span className={`pp-role${p.role !== "membro" ? " g" : ""}`}>{ROLE_LABEL[p.role]}</span>}
              </div>
              <div>
                <span className="mc-lb">Alocação por projeto</span>
                <AllocCell person={p} editable={gestor || p.id === me?.id} />
              </div>
            </div>
          </div>
        ))}
      </div>
      {!gestor && <p className="muted pnl-note">A gerência de cada pessoa é indicada por gerentes e coordenadores. Se a sua precisa mudar, fale com eles.</p>}
    </div>
  );
}

export function SettingsDialog({ onClose, tab: inicial = "projetos" }: { onClose: () => void; tab?: SettingsTab }) {
  const { me, allProjects, profiles } = useWorkspace();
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
    : "Todo mundo tem o mesmo nível: vê e edita tudo da própria gerência. Quem ainda não tem gerência não vê nada até ser indicada." + (me?.is_admin ? " Como administrador, você também define a função de cada pessoa e quem é administrador." : "");
  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg set" role="dialog" aria-label="Configurações">
        <aside className="set-side">
          <h2>Configurações</h2>
          <button className={`set-tab${tab === "projetos" ? " on" : ""}`} onClick={() => setTab("projetos")}>
            <FolderKanban size={16} /> Projetos <span className="set-n">{allProjects.filter((p) => !p.archived).length}</span>
          </button>
          <button className={`set-tab${tab === "membros" ? " on" : ""}`} onClick={() => setTab("membros")}>
            <Users size={16} /> Membros {nAguarda > 0 && isGestor(me) ? <span className="set-n warn">{nAguarda}</span> : <span className="set-n">{profiles.filter((p) => p.active).length}</span>}
          </button>
          <div className="set-me2">
            <Avatar p={me} size={30} />
            <div><b>{displayName(me)}</b><small>{ROLE_LABEL[me?.role ?? "membro"]}{me?.is_admin ? " · Administrador" : ""}{me?.gerencia ? ` · ${AREAS.find((x) => x.key === me.gerencia)?.short}` : ""}</small></div>
          </div>
          <p className="set-help">{ROLE_HELP[me?.role ?? "membro"]}{me?.is_admin ? " Como administrador, também define funções e administradores." : ""}</p>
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
