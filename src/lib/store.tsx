import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEMO, supabase } from "./supabase";
import { normTask, type Area, type Profile, type Project, type Task } from "./types";
import { demoData } from "./demo";
import { DAY, toISO, todayT } from "./dates";
import { EXEMPLOS, MARCA_EXEMPLO, SUBEXEMPLOS } from "./exemplos";
import { autoStatusOn, childrenMap, rollup } from "./tree";

type NewTask = Partial<Omit<Task, "id" | "created_at" | "updated_at">>;

interface Workspace {
  area: Area;
  me: Profile | null;
  /** Gerentes e coordenação enxergam toda a equipe; membros, só o que é seu. */
  seeAll: boolean;
  loading: boolean;
  error: string | null;
  tasks: Task[];
  projects: Project[];
  /** Projetos de todas as gerências que a pessoa pode ver (para a tela de configurações). */
  allProjects: Project[];
  profiles: Profile[];
  childrenOf: Map<string, Task[]>;
  profileById: Map<string, Profile>;
  projectById: Map<string, Project>;
  createTask: (t: NewTask) => Promise<Task | null>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  seedExamples: () => Promise<void>;
  clearExamples: () => Promise<void>;
  createProject: (name: string, color: string, gerencia?: Area) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  updateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  updateProfile: (id: string, patch: Partial<Profile>) => Promise<void>;
  /** atividade recém-concluída sem horas: a interface pergunta o tempo gasto */
  horasPendente: { id: string; title: string } | null;
  dispensarHoras: () => void;
  toast: (msg: string) => void;
}

const Ctx = createContext<Workspace | null>(null);
export const useWorkspace = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace fora do provider");
  return v;
};

const upsert = <T extends { id: string }>(list: T[], row: T) => {
  const i = list.findIndex((x) => x.id === row.id);
  if (i < 0) return [...list, row];
  const next = list.slice();
  next[i] = row;
  return next;
};

export function WorkspaceProvider({ area, me, toast, children }: { area: Area; me: Profile | null; toast: (m: string) => void; children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const tasksRef = useRef<Task[]>([]);
  tasksRef.current = tasks;
  const [projects, setProjects] = useState<Project[]>([]);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [horasPendente, setHorasPendente] = useState<{ id: string; title: string } | null>(null);
  const dispensarHoras = useCallback(() => setHorasPendente(null), []);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const demoRef = useRef(DEMO ? demoData() : null);
  const seeAll = true; // todos têm o mesmo nível de visão; o recorte é por gerência
  const meRef = useRef(me);
  meRef.current = me;
  const mine = (_t: Task) => true;

  // ---------- load + realtime ----------
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    if (DEMO) {
      const d = demoRef.current!;
      setTasks(d.tasks.filter((t) => t.area === area));
      setProjects(d.projects.filter((p) => p.area === area));
      setAllProjects(d.projects);
      setProfiles(d.profiles);
      setLoading(false);
      return;
    }
    const sb = supabase!;
    (async () => {
      const [t, p, u] = await Promise.all([
        sb.from("tasks").select("*").eq("area", area),
        sb.from("projects").select("*").order("position"),
        sb.from("profiles").select("*").eq("active", true),
      ]);
      if (!alive) return;
      const err = t.error || p.error || u.error;
      if (err) setError("Não foi possível carregar os dados. Verifique sua conexão e recarregue a página.");
      setTasks(((t.data as Task[]) ?? []).map(normTask).filter(mine));
      setAllProjects((p.data as Project[]) ?? []);
      setProjects(((p.data as Project[]) ?? []).filter((x) => x.area === area));
      setProfiles((u.data as Profile[]) ?? []);
      setLoading(false);
    })();

    const ch = sb
      .channel(`ws-${area}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `area=eq.${area}` }, (e) => {
        if (e.eventType === "DELETE") setTasks((l) => l.filter((x) => x.id !== (e.old as Task).id));
        else if (mine(normTask(e.new as Task))) setTasks((l) => upsert(l, normTask(e.new as Task)));
        else setTasks((l) => l.filter((x) => x.id !== (e.new as Task).id)); // deixou de ser sua
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, (e) => {
        if (e.eventType === "DELETE") {
          setProjects((l) => l.filter((x) => x.id !== (e.old as Project).id));
          setAllProjects((l) => l.filter((x) => x.id !== (e.old as Project).id));
        } else {
          const n = e.new as Project;
          setAllProjects((l) => upsert(l, n).sort((a, b) => a.position - b.position));
          setProjects((l) => (n.area === area ? upsert(l, n).sort((a, b) => a.position - b.position) : l.filter((x) => x.id !== n.id)));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (e) => {
        if (e.eventType !== "DELETE") setProfiles((l) => upsert(l, e.new as Profile));
      })
      .subscribe();
    return () => {
      alive = false;
      sb.removeChannel(ch);
    };
  }, [area]);

  const fail = useCallback(
    (msg: string, e?: { message?: string } | null) => {
      if (e) console.error(e);
      toast(msg);
    },
    [toast],
  );

  /** Grava no estado e no banco os ajustes automáticos (horas e status) dos ancestrais. */
  const applyRollup = useCallback(
    (patches: Map<string, Partial<Task>>) => {
      if (!patches.size) return;
      setTasks((l) => l.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x)));
      if (DEMO) return;
      for (const [pid, patch] of patches) {
        void supabase!.from("tasks").update(patch).eq("id", pid).then(({ error }) => error && fail("Não foi possível atualizar a atividade-mãe.", error));
      }
    },
    [fail],
  );

  // ---------- actions ----------
  const createTask = useCallback(
    async (t: NewTask): Promise<Task | null> => {
      const now = new Date().toISOString();
      const row: Task = {
        id: crypto.randomUUID(),
        area,
        title: "",
        description: "",
        notes: "",
        status: "todo",
        parent_id: null,
        project_id: null,
        assignee_id: me?.id ?? null,
        assignee_ids: [],
        start_date: null,
        end_date: null,
        due_date: null,
        hours_spent: 0,
        position: Date.now(),
        created_by: me?.id ?? null,
        updated_by: null,
        created_at: now,
        updated_at: now,
        ...t,
      };
      row.assignee_ids = t.assignee_ids ?? (row.assignee_id ? [row.assignee_id] : []);
      row.assignee_id = row.assignee_ids[0] ?? null;
      // subatividade herda o projeto da mãe
      if (row.parent_id && t.project_id === undefined) row.project_id = tasksRef.current.find((x) => x.id === row.parent_id)?.project_id ?? null;
      setTasks((l) => [...l, row]);
      if (row.parent_id) applyRollup(rollup([...tasksRef.current, row], row.parent_id, autoStatusOn(), toISO(todayT())));
      if (DEMO) return row;
      const { created_at, updated_at, updated_by, ...insert } = row;
      void created_at; void updated_at; void updated_by;
      const body: Partial<typeof insert> = { ...insert };
      if (body.parent_id == null) delete body.parent_id; // funciona mesmo antes da migração 0005
      if ((body.assignee_ids?.length ?? 0) <= 1) delete body.assignee_ids; // antes da migração 0012 a coluna não existe
      const { error } = await supabase!.from("tasks").insert(body);
      if (error) {
        setTasks((l) => l.filter((x) => x.id !== row.id));
        if (row.parent_id) applyRollup(rollup(tasksRef.current.filter((x) => x.id !== row.id), row.parent_id, false, ""));
        fail("Não foi possível criar a atividade.", error);
        return null;
      }
      return row;
    },
    [area, me, fail, applyRollup],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      // Ao mudar o status, preenche com a data de hoje o que ainda estiver vazio.
      const atual = tasksRef.current.find((x) => x.id === id);
      if (patch.assignee_id !== undefined && !patch.assignee_ids) patch = { ...patch, assignee_ids: patch.assignee_id ? [patch.assignee_id] : [] };
      if (atual && patch.status && patch.status !== atual.status) {
        const hoje = toISO(todayT());
        patch = { ...patch };
        if ((patch.status === "doing" || patch.status === "done") && !atual.start_date && patch.start_date === undefined) patch.start_date = hoje;
        if (patch.status === "done" && !atual.end_date && patch.end_date === undefined) patch.end_date = hoje;
        // concluída sem horas informadas: avisa e oferece registrar o tempo gasto (mães contam pelas filhas)
        if (patch.status === "done" && !(+atual.hours_spent > 0) && patch.hours_spent === undefined && !tasksRef.current.some((x) => x.parent_id === id)) {
          setHorasPendente({ id, title: atual.title });
        }
      }
      let prev: Task | undefined;
      setTasks((l) =>
        l.map((x) => {
          if (x.id !== id) return x;
          prev = x;
          return { ...x, ...patch, updated_at: new Date().toISOString(), updated_by: me?.id ?? null };
        }),
      );
      if (atual?.parent_id && (patch.status !== undefined || patch.hours_spent !== undefined)) {
        const next = tasksRef.current.map((x) => (x.id === id ? { ...x, ...patch } : x));
        applyRollup(rollup(next, atual.parent_id, autoStatusOn(), toISO(todayT())));
      }
      if (DEMO) return;
      const envio: Partial<Task> = { ...patch };
      if (patch.assignee_ids) {
        envio.assignee_id = patch.assignee_ids[0] ?? null;
        if (patch.assignee_ids.length <= 1 && (atual?.assignee_ids.length ?? 0) <= 1) delete envio.assignee_ids; // funciona antes da migração 0012
      }
      const { error } = await supabase!.from("tasks").update(envio).eq("id", id);
      if (error) {
        if (prev) setTasks((l) => upsert(l, prev!));
        fail("Não foi possível salvar a alteração.", error);
      }
    },
    [me, fail, applyRollup],
  );

  const seedExamples = useCallback(async () => {
    if (!me) return;
    const hoje = new Date();
    const m0 = Date.UTC(hoje.getFullYear(), hoje.getMonth(), 1);
    const pessoas = profiles.filter((p) => p.active).sort((a, b) => (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email, "pt-BR"));
    const lista = pessoas.length ? pessoas : [me];
    const now = new Date().toISOString();
    const rows: Task[] = EXEMPLOS.map((e, i) => ({
      id: crypto.randomUUID(),
      area,
      title: e.titulo,
      description: e.descr,
      notes: MARCA_EXEMPLO,
      status: e.status,
      parent_id: null,
      project_id: projects.find((p) => p.name === e.projeto)?.id ?? null,
      assignee_id: lista[e.pessoa % lista.length]!.id,
      assignee_ids: [lista[e.pessoa % lista.length]!.id],
      start_date: toISO(m0 + e.ini * DAY),
      end_date: toISO(m0 + e.fim * DAY),
      due_date: toISO(m0 + e.prazo * DAY),
      hours_spent: e.horas,
      position: Date.now() + i,
      created_by: me.id,
      updated_by: null,
      created_at: now,
      updated_at: now,
    }));
    for (const e of SUBEXEMPLOS) {
      const mae = rows[e.pai]!;
      rows.push({
        ...mae,
        id: crypto.randomUUID(),
        title: e.titulo,
        description: "",
        status: e.status,
        parent_id: mae.id,
        assignee_id: lista[e.pessoa % lista.length]!.id,
        assignee_ids: [lista[e.pessoa % lista.length]!.id],
        start_date: toISO(m0 + e.ini * DAY),
        end_date: toISO(m0 + e.fim * DAY),
        due_date: toISO(m0 + e.prazo * DAY),
        hours_spent: e.horas,
        position: Date.now() + rows.length,
      });
    }
    for (const mae of rows.filter((r) => !r.parent_id)) {
      const k = rows.filter((r) => r.parent_id === mae.id);
      if (k.length) mae.hours_spent = Math.round(k.reduce((a, r) => a + r.hours_spent, 0) * 10) / 10;
    }
    const ids = new Set(rows.map((r) => r.id));
    setTasks((l) => [...l, ...rows]);
    if (DEMO) return;
    const { error } = await supabase!.from("tasks").insert(rows.map(({ created_at, updated_at, updated_by, ...r }) => { void created_at; void updated_at; void updated_by; const o: Record<string, unknown> = { ...r }; if (o.parent_id == null) delete o.parent_id; return o; }));
    if (error) {
      setTasks((l) => l.filter((x) => !ids.has(x.id)));
      fail("Não foi possível carregar os exemplos.", error);
    } else toast(`${rows.length} atividades de exemplo carregadas.`);
  }, [me, profiles, projects, area, fail, toast]);

  const clearExamples = useCallback(async () => {
    const ids = tasksRef.current.filter((t) => t.notes === MARCA_EXEMPLO).map((t) => t.id);
    if (!ids.length) return;
    setTasks((l) => l.filter((t) => !ids.includes(t.id)));
    if (DEMO) return;
    const { error } = await supabase!.from("tasks").delete().eq("area", area).eq("notes", MARCA_EXEMPLO);
    if (error) fail("Não foi possível remover os exemplos.", error);
    else toast("Exemplos removidos.");
  }, [area, fail, toast]);

  const deleteTask = useCallback(
    async (id: string) => {
      const antes = tasksRef.current;
      const alvo = antes.find((x) => x.id === id);
      // remove também todas as descendentes (o banco apaga em cascata)
      const kids = childrenMap(antes);
      const gone = new Set<string>();
      const walk = (i: string) => { gone.add(i); (kids.get(i) ?? []).forEach((c) => walk(c.id)); };
      walk(id);
      setTasks((l) => l.filter((x) => !gone.has(x.id)));
      if (alvo?.parent_id) applyRollup(rollup(antes.filter((x) => !gone.has(x.id)), alvo.parent_id, autoStatusOn(), toISO(todayT())));
      if (DEMO) return;
      const { error, count } = await supabase!.from("tasks").delete({ count: "exact" }).eq("id", id);
      if (error || count === 0) {
        setTasks(antes);
        fail("Você não tem permissão para excluir esta atividade.", error);
      }
    },
    [fail, applyRollup],
  );

  const createProject = useCallback(
    async (name: string, color: string, gerencia: Area = area) => {
      const row: Project = { id: crypto.randomUUID(), area: gerencia, name, color, position: allProjects.length, archived: false };
      const aqui = gerencia === area;
      setAllProjects((l) => [...l, row]);
      if (aqui) setProjects((l) => [...l, row]);
      if (DEMO) return;
      const { error } = await supabase!.from("projects").insert(row);
      if (error) {
        setAllProjects((l) => l.filter((x) => x.id !== row.id));
        if (aqui) setProjects((l) => l.filter((x) => x.id !== row.id));
        fail("Não foi possível criar o projeto.", error);
      }
    },
    [area, allProjects.length, fail],
  );

  const updateProject = useCallback(
    async (id: string, patch: Partial<Project>) => {
      const antes = allProjects.find((x) => x.id === id);
      if (!antes) return;
      const depois = { ...antes, ...patch };
      const reaplica = (l: Project[]) => (depois.area === area ? (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? depois : x)) : [...l, depois]) : l.filter((x) => x.id !== id));
      setAllProjects((l) => l.map((x) => (x.id === id ? depois : x)));
      setProjects(reaplica);
      if (patch.area && patch.area !== antes.area) {
        // as atividades do projeto acompanham a gerência
        if (patch.area !== area) setTasks((l) => l.filter((t) => t.project_id !== id));
        else if (DEMO) setTasks((l) => l);
        if (!DEMO) {
          // o banco recusa mover para uma gerência que a pessoa não enxerga
        }
      }
      if (DEMO) return;
      const { error } = await supabase!.from("projects").update(patch).eq("id", id);
      if (error) {
        setAllProjects((l) => l.map((x) => (x.id === id ? antes : x)));
        setProjects((l) => (antes.area === area ? (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? antes : x)) : [...l, antes]) : l.filter((x) => x.id !== id)));
        fail("Não foi possível salvar o projeto.", error);
        return;
      }
      if (patch.area && patch.area !== antes.area) {
        await supabase!.from("tasks").update({ area: patch.area }).eq("project_id", id);
        if (patch.area === area) {
          const { data } = await supabase!.from("tasks").select("*").eq("project_id", id);
          setTasks((l) => ((data as Task[]) ?? []).map(normTask).reduce((acc, t) => upsert(acc, t), l));
        }
      }
    },
    [area, allProjects, fail],
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const antes = allProjects.find((x) => x.id === id);
      setAllProjects((l) => l.filter((x) => x.id !== id));
      setProjects((l) => l.filter((x) => x.id !== id));
      setTasks((l) => l.map((t) => (t.project_id === id ? { ...t, project_id: null } : t)));
      if (DEMO) return;
      const { error } = await supabase!.from("projects").delete().eq("id", id);
      if (error) {
        if (antes) { setAllProjects((l) => [...l, antes]); if (antes.area === area) setProjects((l) => [...l, antes]); }
        fail("Não foi possível excluir o projeto.", error);
      }
    },
    [allProjects, area, fail],
  );

  const updateProfile = useCallback(
    async (id: string, patch: Partial<Profile>) => {
      setProfiles((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      if (DEMO) return;
      const { error } = await supabase!.from("profiles").update(patch).eq("id", id);
      if (error) fail("Sem permissão para alterar este perfil.", error);
    },
    [fail],
  );

  const value = useMemo<Workspace>(
    () => ({
      area,
      me,
      seeAll,
      loading,
      error,
      tasks,
      projects,
      allProjects,
      profiles,
      childrenOf: childrenMap(tasks),
      profileById: new Map(profiles.map((p) => [p.id, p])),
      projectById: new Map(projects.map((p) => [p.id, p])),
      createTask,
      updateTask,
      deleteTask,
      seedExamples,
      clearExamples,
      createProject,
      updateProject,
      deleteProject,
      updateProfile,
      horasPendente,
      dispensarHoras,
      toast,
    }),
    [area, me, seeAll, loading, error, tasks, projects, allProjects, profiles, createTask, updateTask, deleteTask, seedExamples, clearExamples, createProject, updateProject, deleteProject, updateProfile, horasPendente, dispensarHoras, toast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
