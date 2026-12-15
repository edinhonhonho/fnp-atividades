import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { BarChart3, CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown, Columns3, GanttChartSquare, LogOut, PanelLeftClose, PanelLeftOpen, Search, Settings, Table2, Wallet, X } from "lucide-react";
import { DEMO, ALLOWED_DOMAIN, isAllowedEmail, supabase } from "./lib/supabase";
import { WorkspaceProvider, useWorkspace } from "./lib/store";
import { DAY, toISO, todayT, toT } from "./lib/dates";
import { ExerciciosProvider, useExercicios } from "./lib/exercicios";
import { HorasPrompt } from "./components/HorasPrompt";
import { AREAS, areasOf, type Area, type Profile } from "./lib/types";
import { demoData } from "./lib/demo";
import { MARCA_EXEMPLO } from "./lib/exemplos";
import { Login } from "./components/Login";
import { TaskPeek } from "./components/TaskPeek";
import { QuickSearch } from "./components/QuickSearch";
import { SettingsDialog, type SettingsTab } from "./components/SettingsDialog";
import { Avatar, FilterDay, Popover, displayName, usePop } from "./components/ui";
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
      <ExerciciosProvider>
        <Shell view={view as ViewKey} toast={toast} />
      </ExerciciosProvider>
      <HorasPrompt />
    </WorkspaceProvider>
  );
}

// ============================================================ layout
function Shell({ view, toast }: { view: ViewKey; toast: (m: string) => void }) {
  const ws = useWorkspace();
  const { area, me, tasks, profileById, loading, error, createTask, deleteTask, seeAll } = ws;
  const [quick, setQuick] = useState(false);
  const nav = useNavigate();
  const finP = new URLSearchParams(useLocation().search).get("p");
  const finE = new URLSearchParams(useLocation().search).get("e");
  const exs = useExercicios();
  const [arr, setArr] = useState<{ id: string; sobre: string | null } | null>(null);
  const [fechados, setFechados] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem("f.fecha") ?? "[]") as string[]); } catch { return new Set(); } });
  const [open, setOpen] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState<SettingsTab | null>(null);
  const [sideOpen, setSideOpen] = useState(() => { try { return localStorage.getItem("f.side") !== "0"; } catch { return true; } });
  const toggleSide = useCallback(() => setSideOpen((v) => { try { localStorage.setItem("f.side", v ? "0" : "1"); } catch { /* ignora */ } return !v; }), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSide(); }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setQuick((v) => !v); }
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = e.target as HTMLElement | null;
        if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
        if (document.querySelector(".dlg, .pop, .peek, .sel-menu")) return;
        e.preventDefault();
        void newTaskRef.current();
      }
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
    if (t) { recemCriadas.current.add(t.id); setOpen(t.id); }
  };
  // atividade criada com N e fechada sem título nem conteúdo: não fica salva
  const recemCriadas = useRef<Set<string>>(new Set());
  const tarefasRef = useRef(tasks); tarefasRef.current = tasks;
  const abertaAntes = useRef<string | null>(null);
  useEffect(() => {
    const antes = abertaAntes.current;
    abertaAntes.current = open;
    if (!antes || antes === open || !recemCriadas.current.has(antes)) return;
    recemCriadas.current.delete(antes);
    const t = tarefasRef.current.find((x) => x.id === antes);
    if (t && !t.title.trim() && !t.description.trim() && !t.notes.trim() && !(t.hours_spent > 0) && !tarefasRef.current.some((x) => x.parent_id === t.id)) void deleteTask(t.id);
  }, [open, deleteTask]);
  const newTaskRef = useRef(newTask); newTaskRef.current = newTask;
  const closePeek = useCallback(() => setOpen(null), []);
  const signOut = () => supabase?.auth.signOut();

  return (
    <div className={`shell${sideOpen ? "" : " collapsed"}`}>
      {/* ---------------- sidebar ---------------- */}
      <aside className="side">
        <div className="side-top">
          <div className="ws">
            <img className="ws-logo" src="/marca/icone-atividades.svg" alt="" />
            <div><b>Atividades</b></div>
            <button className="side-toggle" onClick={toggleSide} title="Recolher barra lateral (Ctrl+B)" aria-label="Recolher barra lateral"><PanelLeftClose size={17} /></button>
          </div>
        </div>
        <div className="side-scroll">
          <GerenciaSwitch area={area} options={AREAS.filter((a) => areasOf(me).includes(a.key))} onPick={(v) => nav(`/${v}/${view}`)} />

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
              {ws.projects.filter((p) => !p.archived).map((p, i) => {
                const lista = exs.of(p.id);
                const ativoP = view === "financas-projetos" && (finP ? finP === p.id : i === 0);
                const aberto = lista.length > 0 && (ativoP || !fechados.has(p.id));
                return (
                  <div key={p.id} className="nav-grp">
                    <div className="nav-row">
                      <NavLink to={`/${area}/financas-projetos?p=${p.id}`} className={`nav${ativoP && !lista.length ? " on" : ""}${ativoP && lista.length ? " cur" : ""}`}>
                        <i className="nav-dot" style={{ background: p.color }} />
                        {p.name}
                      </NavLink>
                      {lista.length > 0 && (
                        <button className={`nav-exp${aberto ? " open" : ""}`} aria-label={aberto ? "Recolher exercícios" : "Expandir exercícios"} onClick={() => setFechados((c) => { const n = new Set(c); if (aberto) n.add(p.id); else n.delete(p.id); try { localStorage.setItem("f.fecha", JSON.stringify([...n])); } catch { /* ignora */ } return n; })}>
                          <ChevronRight size={14} />
                        </button>
                      )}
                    </div>
                    {aberto && lista.map((e, j) => (
                      <NavLink key={e.id} to={`/${area}/financas-projetos?p=${p.id}&e=${e.id}`} draggable
                        onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; setArr({ id: e.id, sobre: null }); }}
                        onDragOver={(ev) => { if (!arr || arr.id === e.id || !lista.some((x) => x.id === arr.id)) return; ev.preventDefault(); if (arr.sobre !== e.id) setArr({ ...arr, sobre: e.id }); }}
                        onDrop={(ev) => { ev.preventDefault(); if (arr && lista.some((x) => x.id === arr.id)) void exs.move(arr.id, e.id); setArr(null); }}
                        onDragEnd={() => setArr(null)}
                        className={`nav sub${ativoP && (finE ? finE === e.id : j === 0) ? " on" : ""}${arr?.sobre === e.id ? " drop" : ""}`}>
                        {e.name}
                      </NavLink>
                    ))}
                  </div>
                );
              })}
              {ws.projects.every((p) => p.archived) && (
                <button className="nav" onClick={() => setShowSettings("projetos")}><Wallet />Criar projeto</button>
              )}
            </>
          )}
        </div>
        <div className="side-foot">
          <div className="side-tips">
            <div><kbd className="kbd">N</kbd> nova atividade</div>
            <div><kbd className="kbd">Ctrl K</kbd> busca global</div>
            <div><kbd className="kbd">Ctrl B</kbd> expande/oculta o menu</div>
          </div>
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
        {(() => {
          const temExemplos = !DEMO && !isFin && !ws.loading && ws.area === "mobilidade" && ws.tasks.some((t) => t.notes === MARCA_EXEMPLO);
          if (sideOpen && !DEMO && !temExemplos) return null;
          return (
            <div className="crumbs">
              {!sideOpen && <button className="side-toggle open" onClick={toggleSide} title="Abrir barra lateral (Ctrl+B)" aria-label="Abrir barra lateral"><PanelLeftOpen size={17} /></button>}
              {DEMO && <span className="demo">Modo demonstração · dados fictícios</span>}
              {temExemplos && <button className="ex-btn" onClick={() => { if (confirm("Remover todas as atividades de exemplo? As suas atividades reais não são afetadas.")) void ws.clearExamples(); }}>Remover exemplos</button>}
            </div>
          );
        })()}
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

function GerenciaSwitch({ area, options, onPick }: { area: Area; options: typeof AREAS; onPick: (a: Area) => void }) {
  const pop = usePop();
  const cur = AREAS.find((a) => a.key === area)!;
  const multi = options.length > 1;
  const body = (
    <>
      <span className="gs-t"><small>Gerência</small><b>{cur.short}</b></span>
      {multi && <ChevronsUpDown size={15} />}
    </>
  );
  return (
    <>
      {multi ? <button className={`gs${pop.anchor ? " open" : ""}`} onClick={pop.open}>{body}</button> : <div className="gs one">{body}</div>}
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={pop.anchor.getBoundingClientRect().width}>
          {options.map((o) => (
            <button key={o.key} className="opt gs-opt" onClick={() => { pop.close(); if (o.key !== area) onPick(o.key); }}>
              <span className="gs-t"><b>{o.short}</b><small>{o.label}</small></span>
              {o.key === area && <Check className="ck" />}
            </button>
          ))}
        </Popover>
      )}
    </>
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
  const on = !!(value.from || value.to);
  const hoje = todayT();
  const dow = new Date(hoje).getUTCDay();
  const seg = hoje - ((dow + 6) % 7) * DAY;
  const mes = new Date(hoje);
  const y = mes.getUTCFullYear(), m = mes.getUTCMonth();
  const presets: [string, Faixa][] = [
    ["Hoje", { from: toISO(hoje), to: toISO(hoje) }],
    ["Esta semana", { from: toISO(seg), to: toISO(seg + 6 * DAY) }],
    ["Próximos 7 dias", { from: toISO(hoje), to: toISO(hoje + 7 * DAY) }],
    ["Este mês", { from: toISO(Date.UTC(y, m, 1)), to: toISO(Date.UTC(y, m + 1, 0)) }],
    ["Mês que vem", { from: toISO(Date.UTC(y, m + 1, 1)), to: toISO(Date.UTC(y, m + 2, 0)) }],
  ];
  const atual = presets.find(([, r]) => r.from === value.from && r.to === value.to)?.[0];
  return (
    <>
      <button className={`fchip${atual ? " on" : ""}`} onClick={pop.open}>
        <CalendarDays size={13} /> {atual ?? "Período"} <ChevronDown size={13} />
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={210}>
          {presets.map(([l, r]) => (
            <button key={l} className="opt" onClick={() => { onChange(r); pop.close(); }}>
              {l}{atual === l && <Check className="ck" />}
            </button>
          ))}
          {on && <><hr /><button className="opt" onClick={() => { onChange({ from: null, to: null }); pop.close(); }}><X size={13} /> Limpar período</button></>}
        </Popover>
      )}
      <FilterDay label="De" value={value.from} onPick={(d) => onChange({ from: d, to: d && value.to && d > value.to ? d : value.to })} />
      <FilterDay label="Até" value={value.to} onPick={(d) => onChange({ from: d && value.from && d < value.from ? d : value.from, to: d })} />
    </>
  );
}

