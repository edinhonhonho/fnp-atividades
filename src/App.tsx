import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { BarChart3, CalendarDays, Check, ChevronDown, Columns3, GanttChartSquare, LogOut, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Table2, Wallet, X } from "lucide-react";
import { DEMO, ALLOWED_DOMAIN, isAllowedEmail, supabase } from "./lib/supabase";
import { WorkspaceProvider, useWorkspace } from "./lib/store";
import { DAY, fmtShort, toISO, todayT, toT } from "./lib/dates";
import { AREAS, areasOf, type Area, type Profile } from "./lib/types";
import { demoData } from "./lib/demo";
import { MARCA_EXEMPLO } from "./lib/exemplos";
import { Login } from "./components/Login";
import { TaskPeek } from "./components/TaskPeek";
import { QuickSearch } from "./components/QuickSearch";
import { SettingsDialog, type SettingsTab } from "./components/SettingsDialog";
import { Select } from "./components/Select";
import { Avatar, DateMenu, Popover, displayName, usePop } from "./components/ui";
import { TableView } from "./views/TableView";
import { BoardView } from "./views/BoardView";
import { TimelineView } from "./views/TimelineView";
import { WeekView } from "./views/WeekView";
import { ManagerView } from "./views/ManagerView";
import { FinanceView } from "./views/FinanceView";

const VIEWS = [
  { key: "tabela", label: "Tabela", icon: Table2 },
  { key: "quadro", label: "Quadro", icon: Columns3 },
  { key: "linha-do-tempo", label: "Linha do tempo", icon: GanttChartSquare },
  { key: "semana", label: "Semana", icon: CalendarDays },
  { key: "dedicacao", label: "Dedicação", icon: BarChart3 },
] as const;
type ViewKey = (typeof VIEWS)[number]["key"] | "financas" | "financas-projetos";

// ============================================================ auth
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Profile | null>(DEMO ? demoData().profiles.find((p) => p.id === "u-edinho")! : null);
  const [ready, setReady] = useState(DEMO);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout((toast as unknown as { h?: number }).h);
    (toast as unknown as { h?: number }).h = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  useEffect(() => {
    if (DEMO) return;
    const sb = supabase!;
    sb.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (DEMO || !session) return;
    const email = session.user.email;
    if (!isAllowedEmail(email)) {
      setAuthError(`A conta ${email} não é da FNP. Entre com seu e-mail @${ALLOWED_DOMAIN}.`);
      void supabase!.auth.signOut();
      setReady(true);
      return;
    }
    let tries = 0;
    const load = async () => {
      const { data, error: selErr } = await supabase!.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
      if (data) { setMe(data as Profile); setReady(true); }
      else if (selErr) { setAuthError(`Não foi possível carregar seu perfil (${selErr.code ?? "erro"}: ${selErr.message}). Rode supabase/migrations/0003_permissoes.sql no SQL Editor.`); setReady(true); }
      else if (tries++ < 5) setTimeout(load, 600);
      else {
        // Sem perfil (cadastro anterior ao banco): cria o próprio perfil.
        const u = session.user, meta = (u.user_metadata ?? {}) as Record<string, string>;
        const { data: novo, error: insErr } = await supabase!.from("profiles")
          .insert({ id: u.id, email: u.email, full_name: meta.full_name ?? meta.name ?? (u.email ?? "").split("@")[0], avatar_url: meta.avatar_url ?? null })
          .select("*").maybeSingle();
        if (novo) setMe(novo as Profile);
        else setAuthError(`Não foi possível carregar seu perfil${insErr ? ` (${insErr.code ?? "erro"}: ${insErr.message})` : ""}. Rode os arquivos de supabase/migrations no SQL Editor, incluindo o 0003_permissoes.sql.`);
        setReady(true);
      }
    };
    void load();
  }, [session]);

  if (!ready) return <div className="boot"><img className="ws-logo" src="/marca/icone-atividades.svg" alt="" /></div>;
  if (!DEMO && (!session || !me)) return <Login error={authError} />;

  return (
    <>
      <Routes>
        <Route path="/:area/:view" element={<Workspace me={me} toast={toast} />} />
        <Route path="*" element={<Navigate to={`/${areasOf(me)[0] ?? "mobilidade"}/tabela`} replace />} />
      </Routes>
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </>
  );
}

function SemGerencia({ me }: { me: Profile | null }) {
  return (
    <div className="boot" style={{ flexDirection: "column", gap: 10, textAlign: "center", padding: 24 }}>
      <img className="ws-logo" src="/marca/icone-atividades.svg" alt="" />
      <h2 style={{ margin: 0, fontFamily: "var(--font-title)" }}>Aguardando liberação</h2>
      <p className="muted" style={{ maxWidth: 420, margin: 0 }}>
        {me?.email ? <>Você entrou como <b>{me.email}</b>. </> : null}
        Peça a um gerente ou coordenador para indicar a sua gerência. Depois disso, é só recarregar esta página.
      </p>
      <button className="tool" onClick={() => location.reload()}>Recarregar</button>
    </div>
  );
}

function Workspace({ me, toast }: { me: Profile | null; toast: (m: string) => void }) {
  const { area, view } = useParams();
  const permitidas = areasOf(me);
  if (!permitidas.length) return <SemGerencia me={me} />;
  if (AREAS.some((a) => a.key === area) && !permitidas.includes(area as Area)) return <Navigate to={`/${permitidas[0]}/${view ?? "tabela"}`} replace />;
  if (view === "gestao") return <Navigate to={`/${area}/dedicacao`} replace />;
  if (view === "financas") return <Navigate to={`/${area}/financas-projetos`} replace />;
  if (!AREAS.some((a) => a.key === area) || !(VIEWS.some((v) => v.key === view) || view === "financas" || view === "financas-projetos")) return <Navigate to="/mobilidade/tabela" replace />;
  return (
    <WorkspaceProvider area={area as Area} me={me} toast={toast}>
      <Shell view={view as ViewKey} toast={toast} />
    </WorkspaceProvider>
  );
}

// ============================================================ layout
function Shell({ view, toast }: { view: ViewKey; toast: (m: string) => void }) {
  const ws = useWorkspace();
  const { area, me, tasks, profileById, loading, error, createTask, seeAll } = ws;
  const [quick, setQuick] = useState(false);
  const nav = useNavigate();
  const finP = new URLSearchParams(useLocation().search).get("p");
  const [open, setOpen] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState<SettingsTab | null>(null);
  const [sideOpen, setSideOpen] = useState(() => { try { return localStorage.getItem("f.side") !== "0"; } catch { return true; } });
  const toggleSide = useCallback(() => setSideOpen((v) => { try { localStorage.setItem("f.side", v ? "0" : "1"); } catch { /* ignora */ } return !v; }), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSide(); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setQuick((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSide]);
  const [q, setQ] = useState("");
  const [project, setProject] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(() => (seeAll && me ? me.id : null));
  const personInit = useRef(!!(seeAll && me));
  useEffect(() => { if (!personInit.current && seeAll && me) { personInit.current = true; setPerson(me.id); } }, [seeAll, me]);
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [hideDone, setHideDone] = useState(() => localStorage.getItem("f.hideDone") === "1");
  useEffect(() => localStorage.setItem("f.hideDone", hideDone ? "1" : "0"), [hideDone]);
  useEffect(() => { setProject(null); setOpen(null); }, [area]);

  const areaInfo = AREAS.find((a) => a.key === area)!;
  const isFin = view === "financas" || view === "financas-projetos";
  const v = VIEWS.find((x) => x.key === view) ?? { key: "financas", label: "Finanças · Projetos" };
  const isMgr = view === "dedicacao";

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return tasks.filter((t) =>
      (!project || t.project_id === project) &&
      (!person || t.assignee_ids.includes(person)) &&
      noPeriodo(t, range) &&
      (!hideDone || view === "quadro" || view === "semana" || isMgr || t.status !== "done") &&
      (!s || `${t.title} ${t.description} ${t.notes}`.toLowerCase().includes(s)),
    );
  }, [tasks, q, project, person, range, hideDone, view, isMgr]);

  const newTask = async () => {
    const t = await createTask({ project_id: project, assignee_id: person ?? me?.id ?? null });
    if (t) setOpen(t.id);
  };
  const closePeek = useCallback(() => setOpen(null), []);
  const signOut = () => supabase?.auth.signOut();

  return (
    <div className={`shell${sideOpen ? "" : " collapsed"}`}>
      {/* ---------------- sidebar ---------------- */}
      <aside className="side">
        <div className="side-top">
          <div className="ws">
            <img className="ws-logo" src="/marca/icone-atividades.svg" alt="" />
            <div><b>Atividades</b><small>Controle de atividades</small></div>
            <button className="side-toggle" onClick={toggleSide} title="Recolher barra lateral (Ctrl+B)" aria-label="Recolher barra lateral"><PanelLeftClose size={17} /></button>
          </div>
        </div>
        <div className="side-scroll">
          <button className="nav gsearch" onClick={() => setQuick(true)} title="Busca global (Ctrl+K)">
            <Search />
            Buscar
            <kbd className="kbd">Ctrl K</kbd>
          </button>
          <div className="side-label">Gerência</div>
          {areasOf(me).length > 1 ? (
            <Select
              className="gsw"
              value={area}
              options={AREAS.filter((a) => areasOf(me).includes(a.key)).map((a) => ({ value: a.key, label: a.short, hint: a.label, dot: a.key === "mobilidade" ? "#2563b0" : "#1c8846" }))}
              onChange={(v) => nav(`/${v}/${view}`)}
            />
          ) : (
            <div className="gsw-one">{areaInfo.short}</div>
          )}

          <div className="side-label">Atividades</div>
          {VIEWS.map((x) => (
            <NavLink key={x.key} to={`/${area}/${x.key}`} className={`nav${x.key === view ? " on" : ""}`}>
              <x.icon />
              {x.label}
            </NavLink>
          ))}

          {seeAll && (
            <>
              <div className="side-label">Finanças</div>
              {ws.projects.filter((p) => !p.archived).map((p, i) => (
                <NavLink key={p.id} to={`/${area}/financas-projetos?p=${p.id}`} className={`nav${view === "financas-projetos" && (finP ? finP === p.id : i === 0) ? " on" : ""}`}>
                  <i className="nav-dot" style={{ background: p.color }} />
                  {p.name}
                </NavLink>
              ))}
              {ws.projects.every((p) => p.archived) && (
                <button className="nav" onClick={() => setShowSettings("projetos")}><Wallet />Criar projeto</button>
              )}
            </>
          )}
        </div>
        <div className="side-foot">
          <div className="user">
            <Avatar p={me} size={28} />
            <div className="nm">{displayName(me)}<small>{me?.email}</small></div>
            <button className="tool" title="Configurações" onClick={() => setShowSettings("projetos")}><Settings size={15} /></button>
            {!DEMO && <button className="tool" title="Sair" onClick={signOut}><LogOut size={15} /></button>}
          </div>
        </div>
      </aside>

      {/* ---------------- main ---------------- */}
      <main className="main">
        <div className="crumbs">
          {!sideOpen && <button className="side-toggle open" onClick={toggleSide} title="Abrir barra lateral (Ctrl+B)" aria-label="Abrir barra lateral"><PanelLeftOpen size={17} /></button>}
          <span>{areaInfo.short}</span>
          <span className="sep">/</span>
          <span style={{ color: "var(--ink)" }}>{v.label}</span>
          {DEMO && <span className="demo">Modo demonstração · dados fictícios</span>}
          {!DEMO && !isFin && !ws.loading && ws.area === "mobilidade" && (ws.tasks.some((t) => t.notes === MARCA_EXEMPLO)
            ? <button className="ex-btn" onClick={() => { if (confirm("Remover todas as atividades de exemplo? As suas atividades reais não são afetadas.")) void ws.clearExamples(); }}>Remover exemplos</button>
            : <button className="ex-btn" onClick={() => void ws.seedExamples()}>Carregar dados de exemplo</button>)}
        </div>
        <div className="page">
          <div className="page-head">
            <h1 className="page-title">{areaInfo.label.replace("Gerência de ", "")}</h1>
            <p className="page-sub">
              {isFin ? "Orçamento dos projetos: quanto já foi gasto e quanto está planejado, por categoria." : isMgr ? "Em quais projetos cada pessoa da equipe está dedicando as horas registradas." : seeAll ? `${areaInfo.label} · atividades, prazos e horas da equipe.` : `${areaInfo.label} · suas atividades, prazos e horas.`}
            </p>
          </div>

          {!isFin && <div className="dbbar">
            {VIEWS.map((x) => (
              <NavLink key={x.key} to={`/${area}/${x.key}`} className={`vtab${x.key === view ? " on" : ""}`}>
                <x.icon />
                {x.label}
              </NavLink>
            ))}
            <span className="grow" />
            {!isMgr && (
              <>
                <label className="search-box"><Search size={15} /><input placeholder="Buscar atividades…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
                <button className="btn-new" onClick={newTask}><Plus />Nova</button>
              </>
            )}
          </div>}

          {!isMgr && !isFin && (
            <div className="filters">
              <FilterProject value={project} onChange={setProject} />
              {seeAll && <FilterPerson value={person} onChange={setPerson} />}
              <FilterDate value={range} onChange={setRange} />
              {view !== "quadro" && (
                <button className={`fchip${hideDone ? " on" : ""}`} onClick={() => setHideDone(!hideDone)}>
                  {hideDone && <Check size={13} />} Ocultar concluídas
                </button>
              )}
              {(project || person || q || range.from || range.to) && (
                <button className="fchip" onClick={() => { setProject(null); setPerson(null); setQ(""); setRange({ from: null, to: null }); }}><X size={13} /> Limpar filtros</button>
              )}
            </div>
          )}

          <div className="content">
            {error && <div className="err-banner">{error}</div>}
            {loading ? (
              <div className="skeleton">{Array.from({ length: 6 }, (_, i) => <div key={i} />)}</div>
            ) : isFin ? (
              seeAll ? <FinanceView onManageProjects={() => setShowSettings("projetos")} toast={toast} /> : <Navigate to={`/${area}/tabela`} replace />
            ) : view === "tabela" ? (
              <TableView tasks={visible} onOpen={setOpen} />
            ) : view === "quadro" ? (
              <BoardView tasks={visible} onOpen={setOpen} />
            ) : view === "semana" ? (
              <WeekView tasks={visible} onOpen={setOpen} />
            ) : view === "linha-do-tempo" ? (
              <TimelineView tasks={visible} onOpen={setOpen} />
            ) : (
              <ManagerView tasks={tasks} />
            )}
          </div>
        </div>
      </main>

      {quick && <QuickSearch onPick={setOpen} onFin={(pid, eid) => nav(`/${area}/financas-projetos?p=${pid}${eid ? `&l=${eid}` : ""}`)} onClose={() => setQuick(false)} />}
      {open && <TaskPeek id={open} onClose={closePeek} onOpen={setOpen} />}
      {showSettings && <SettingsDialog tab={showSettings} onClose={() => setShowSettings(null)} />}
      {/* força re-render de nomes quando perfis chegam */}
      <span hidden>{profileById.size}</span>
    </div>
  );
}

function FilterProject({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const { projects, projectById } = useWorkspace();
  const pop = usePop();
  const p = value ? projectById.get(value) : null;
  return (
    <>
      <button className={`fchip${p ? " on" : ""}`} onClick={pop.open}>
        {p && <span className="dot" style={{ background: p.color }} />}
        {p ? p.name : "Projeto"} <ChevronDown size={13} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close}>
          <button className="opt" onClick={() => { onChange(null); pop.close(); }}>Todos os projetos{!value && <Check className="ck" />}</button>
          <hr />
          {projects.filter((x) => !x.archived).map((x) => (
            <button key={x.id} className="opt" onClick={() => { onChange(x.id); pop.close(); }}>
              <span className="dot" style={{ background: x.color }} />{x.name}{value === x.id && <Check className="ck" />}
            </button>
          ))}
        </Popover>
      )}
    </>
  );
}

function FilterPerson({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const { profiles, profileById, me, tasks } = useWorkspace();
  const pop = usePop();
  const p = value ? profileById.get(value) : null;
  const people = profiles.filter((x) => x.id === me?.id || tasks.some((t) => t.assignee_ids.includes(x.id))).sort((a, b) => displayName(a).localeCompare(displayName(b)));
  return (
    <>
      <button className={`fchip${p ? " on" : ""}`} onClick={pop.open}>
        {p && <Avatar p={p} size={16} />}
        {p ? (p.id === me?.id ? "Eu" : displayName(p)) : "Responsável"} <ChevronDown size={13} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close}>
          <button className="opt" onClick={() => { onChange(null); pop.close(); }}>Toda a equipe{!value && <Check className="ck" />}</button>
          <hr />
          {people.map((x) => (
            <button key={x.id} className="opt" onClick={() => { onChange(x.id); pop.close(); }}>
              <Avatar p={x} />{displayName(x)}{x.id === me?.id && <span className="muted">(você)</span>}{value === x.id && <Check className="ck" />}
            </button>
          ))}
        </Popover>
      )}
    </>
  );
}

// ---------------------------------------------------------------- filtro por data
type Faixa = { from: string | null; to: string | null };
/** A atividade entra se o intervalo entre sua primeira e última data (início, fim, prazo) cruza o período. */
function noPeriodo(t: { title: string; start_date: string | null; end_date: string | null; due_date: string | null }, r: Faixa) {
  if (!r.from && !r.to) return true;
  const ds = [t.start_date, t.end_date, t.due_date].map(toT).filter((x): x is number => x != null);
  if (!ds.length) return !t.title.trim(); // sem datas só aparece enquanto ainda é uma atividade nova, em branco
  const a = Math.min(...ds), b = Math.max(...ds);
  const f = toT(r.from) ?? -Infinity, to = toT(r.to) ?? Infinity;
  return a <= to && b >= f;
}

function FilterDate({ value, onChange }: { value: Faixa; onChange: (v: Faixa) => void }) {
  const pop = usePop();
  const [campo, setCampo] = useState<"from" | "to" | null>(null);
  const on = !!(value.from || value.to);
  const hoje = todayT();
  const dow = new Date(hoje).getUTCDay();
  const seg = hoje - ((dow + 6) % 7) * DAY;
  const mes = new Date(hoje);
  const ini = Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth(), 1);
  const fim = Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 0);
  const presets: [string, Faixa][] = [
    ["Hoje", { from: toISO(hoje), to: toISO(hoje) }],
    ["Esta semana", { from: toISO(seg), to: toISO(seg + 6 * DAY) }],
    ["Próximos 7 dias", { from: toISO(hoje), to: toISO(hoje + 7 * DAY) }],
    ["Este mês", { from: toISO(ini), to: toISO(fim) }],
    ["Mês que vem", { from: toISO(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 1)), to: toISO(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 2, 0)) }],
  ];
  const label = !on ? "Data" : value.from && value.to ? (value.from === value.to ? fmtShort(value.from) : `${fmtShort(value.from)} – ${fmtShort(value.to)}`) : value.from ? `a partir de ${fmtShort(value.from)}` : `até ${fmtShort(value.to)}`;
  return (
    <>
      <button className={`fchip${on ? " on" : ""}`} onClick={pop.open}>
        <CalendarDays size={13} /> {label} <ChevronDown size={13} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={() => { pop.close(); setCampo(null); }} width={260}>
          <div className="pop-label">Período</div>
          {presets.map(([l, r]) => (
            <button key={l} className="opt" onClick={() => { onChange(r); pop.close(); }}>
              {l}{value.from === r.from && value.to === r.to && <Check className="ck" />}
            </button>
          ))}
          <hr />
          <div className="pop-label">Personalizado</div>
          <div className="fdate">
            {(["from", "to"] as const).map((k) => (
              <button key={k} className={`fd${campo === k ? " on" : ""}`} onClick={() => setCampo(campo === k ? null : k)}>
                <small>{k === "from" ? "De" : "Até"}</small>
                <span className={value[k] ? "" : "ph"}>{value[k] ? fmtShort(value[k]) : "Escolher"}</span>
              </button>
            ))}
          </div>
          {campo && (
            <DateMenu
              key={campo}
              value={value[campo]}
              onPick={(d) => {
                const nv = { ...value, [campo]: d };
                if (nv.from && nv.to && nv.from > nv.to) { if (campo === "from") nv.to = d; else nv.from = d; }
                onChange(nv);
                setCampo(campo === "from" && d && !nv.to ? "to" : null);
              }}
            />
          )}
          {on && <button className="opt" onClick={() => { onChange({ from: null, to: null }); pop.close(); }}><X size={13} /> Limpar período</button>}
        </Popover>
      )}
    </>
  );
}
