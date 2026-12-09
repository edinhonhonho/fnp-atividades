import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEMO, supabase } from "./supabase";
import type { Area, Profile, Project, Task } from "./types";
import { demoData } from "./demo";
import { DAY, toISO, todayT } from "./dates";
import { EXEMPLOS, MARCA_EXEMPLO } from "./exemplos";

type NewTask = Partial<Omit<Task, "id" | "created_at" | "updated_at">>;

interface Workspace {
  area: Area;
  me: Profile | null;
  loading: boolean;
  error: string | null;
  tasks: Task[];
  projects: Project[];
  profiles: Profile[];
  profileById: Map<string, Profile>;
  projectById: Map<string, Project>;
  createTask: (t: NewTask) => Promise<Task | null>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  seedExamples: () => Promise<void>;
  clearExamples: () => Promise<void>;
  createProject: (name: string, color: string) => Promise<void>;
  updateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  updateProfile: (id: string, patch: Partial<Profile>) => Promise<void>;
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
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const demoRef = useRef(DEMO ? demoData() : null);

  // ---------- load + realtime ----------
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    if (DEMO) {
      const d = demoRef.current!;
      setTasks(d.tasks.filter((t) => t.area === area));
      setProjects(d.projects.filter((p) => p.area === area));
      setProfiles(d.profiles);
      setLoading(false);
      return;
    }
    const sb = supabase!;
    (async () => {
      const [t, p, u] = await Promise.all([
        sb.from("tasks").select("*").eq("area", area),
        sb.from("projects").select("*").eq("area", area).order("position"),
        sb.from("profiles").select("*").eq("active", true),
      ]);
      if (!alive) return;
      const err = t.error || p.error || u.error;
      if (err) setError("Não foi possível carregar os dados. Verifique sua conexão e recarregue a página.");
      setTasks((t.data as Task[]) ?? []);
      setProjects((p.data as Project[]) ?? []);
      setProfiles((u.data as Profile[]) ?? []);
      setLoading(false);
    })();

    const ch = sb
      .channel(`ws-${area}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `area=eq.${area}` }, (e) => {
        if (e.eventType === "DELETE") setTasks((l) => l.filter((x) => x.id !== (e.old as Task).id));
        else setTasks((l) => upsert(l, e.new as Task));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "projects", filter: `area=eq.${area}` }, (e) => {
        if (e.eventType === "DELETE") setProjects((l) => l.filter((x) => x.id !== (e.old as Project).id));
        else setProjects((l) => upsert(l, e.new as Project).sort((a, b) => a.position - b.position));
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
        project_id: null,
        assignee_id: me?.id ?? null,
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
      setTasks((l) => [...l, row]);
      if (DEMO) return row;
      const { created_at, updated_at, updated_by, ...insert } = row;
      void created_at; void updated_at; void updated_by;
      const { error } = await supabase!.from("tasks").insert(insert);
      if (error) {
        setTasks((l) => l.filter((x) => x.id !== row.id));
        fail("Não foi possível criar a atividade.", error);
        return null;
      }
      return row;
    },
    [area, me, fail],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      // Ao mudar o status, preenche com a data de hoje o que ainda estiver vazio.
      const atual = tasksRef.current.find((x) => x.id === id);
      if (atual && patch.status && patch.status !== atual.status) {
        const hoje = toISO(todayT());
        patch = { ...patch };
        if ((patch.status === "doing" || patch.status === "done") && !atual.start_date && patch.start_date === undefined) patch.start_date = hoje;
        if (patch.status === "done" && !atual.end_date && patch.end_date === undefined) patch.end_date = hoje;
      }
      let prev: Task | undefined;
      setTasks((l) =>
        l.map((x) => {
          if (x.id !== id) return x;
          prev = x;
          return { ...x, ...patch, updated_at: new Date().toISOString(), updated_by: me?.id ?? null };
        }),
      );
      if (DEMO) return;
      const { error } = await supabase!.from("tasks").update(patch).eq("id", id);
      if (error) {
        if (prev) setTasks((l) => upsert(l, prev!));
        fail("Não foi possível salvar a alteração.", error);
      }
    },
    [me, fail],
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
      project_id: projects.find((p) => p.name === e.projeto)?.id ?? null,
      assignee_id: lista[e.pessoa % lista.length]!.id,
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
    const ids = new Set(rows.map((r) => r.id));
    setTasks((l) => [...l, ...rows]);
    if (DEMO) return;
    const { error } = await supabase!.from("tasks").insert(rows.map(({ created_at, updated_at, updated_by, ...r }) => { void created_at; void updated_at; void updated_by; return r; }));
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
      let prev: Task | undefined;
      setTasks((l) => {
        prev = l.find((x) => x.id === id);
        return l.filter((x) => x.id !== id);
      });
      if (DEMO) return;
      const { error, count } = await supabase!.from("tasks").delete({ count: "exact" }).eq("id", id);
      if (error || count === 0) {
        if (prev) setTasks((l) => upsert(l, prev!));
        fail("Você não tem permissão para excluir esta atividade.", error);
      }
    },
    [fail],
  );

  const createProject = useCallback(
    async (name: string, color: string) => {
      const row: Project = { id: crypto.randomUUID(), area, name, color, position: projects.length, archived: false };
      setProjects((l) => [...l, row]);
      if (DEMO) return;
      const { error } = await supabase!.from("projects").insert(row);
      if (error) {
        setProjects((l) => l.filter((x) => x.id !== row.id));
        fail("Não foi possível criar o projeto.", error);
      }
    },
    [area, projects.length, fail],
  );

  const updateProject = useCallback(
    async (id: string, patch: Partial<Project>) => {
      setProjects((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      if (DEMO) return;
      const { error } = await supabase!.from("projects").update(patch).eq("id", id);
      if (error) fail("Não foi possível salvar o projeto.", error);
    },
    [fail],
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
      loading,
      error,
      tasks,
      projects,
      profiles,
      profileById: new Map(profiles.map((p) => [p.id, p])),
      projectById: new Map(projects.map((p) => [p.id, p])),
      createTask,
      updateTask,
      deleteTask,
      seedExamples,
      clearExamples,
      createProject,
      updateProject,
      updateProfile,
      toast,
    }),
    [area, me, loading, error, tasks, projects, profiles, createTask, updateTask, deleteTask, seedExamples, clearExamples, createProject, updateProject, updateProfile, toast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
