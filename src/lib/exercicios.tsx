import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEMO, supabase } from "./supabase";
import { useWorkspace } from "./store";
import type { BudgetLine, Exercise } from "./types";

interface Ex {
  exercises: Exercise[];
  /** exercícios de um projeto, na ordem */
  of: (projectId: string) => Exercise[];
  add: (projectId: string, name: string) => Promise<Exercise | null>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** coloca o exercício antes de outro (ou no fim, se antes for null) */
  move: (id: string, antes: string | null) => Promise<void>;
}
const Ctx = createContext<Ex | null>(null);
export const useExercicios = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useExercicios fora do provider");
  return v;
};

/** Exercício a que uma categoria pertence (sem exercício marcado = primeiro do projeto). */
export const exercicioDe = (l: BudgetLine, lista: Exercise[]) => l.exercise_id ?? lista[0]?.id ?? null;

export function ExerciciosProvider({ children }: { children: ReactNode }) {
  const { projects, seeAll, toast } = useWorkspace();
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const key = projects.map((p) => p.id).join(",");

  useEffect(() => {
    if (!seeAll || !projects.length) { setExercises([]); return; }
    if (DEMO) {
      const amb = projects.find((p) => p.name === "AMB");
      setExercises(amb ? ["Ano 1", "Ano 2", "Ano 3"].map((name, i) => ({ id: `ex-demo-${i}`, project_id: amb.id, name, position: i })) : []);
      return;
    }
    let vivo = true;
    void supabase!.from("exercises").select("*").in("project_id", projects.map((p) => p.id)).order("position").then(({ data, error }) => {
      if (!vivo) return;
      if (error) { setExercises([]); return; } // migração 0017 ainda não rodou: sem exercícios
      setExercises((data as Exercise[]) ?? []);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, seeAll]);

  const of = useCallback((pid: string) => exercises.filter((e) => e.project_id === pid).sort((a, b) => a.position - b.position), [exercises]);

  const add = useCallback(async (project_id: string, name: string) => {
    const pos = exercises.filter((e) => e.project_id === project_id).reduce((m, e) => Math.max(m, e.position), -1) + 1;
    const row: Exercise = { id: crypto.randomUUID(), project_id, name, position: pos };
    setExercises((l) => [...l, row]);
    if (DEMO) return row;
    const { error } = await supabase!.from("exercises").insert(row);
    if (error) { setExercises((l) => l.filter((x) => x.id !== row.id)); toast("Não foi possível criar o exercício. A migração 0017 foi executada?"); return null; }
    return row;
  }, [exercises, toast]);

  const rename = useCallback(async (id: string, name: string) => {
    const antes = exercises.find((x) => x.id === id);
    setExercises((l) => l.map((x) => (x.id === id ? { ...x, name } : x)));
    if (DEMO) return;
    const { error } = await supabase!.from("exercises").update({ name }).eq("id", id);
    if (error) { if (antes) setExercises((l) => l.map((x) => (x.id === id ? antes : x))); toast("Não foi possível renomear o exercício."); }
  }, [exercises, toast]);

  const remove = useCallback(async (id: string) => {
    const antes = exercises;
    setExercises((l) => l.filter((x) => x.id !== id));
    if (DEMO) return;
    const { error } = await supabase!.from("exercises").delete().eq("id", id);
    if (error) { setExercises(antes); toast("Não foi possível excluir o exercício."); }
  }, [exercises, toast]);

  const move = useCallback(async (id: string, antes: string | null) => {
    const alvo = exercises.find((x) => x.id === id);
    if (!alvo || id === antes) return;
    const lista = of(alvo.project_id).filter((x) => x.id !== id);
    const i = antes ? lista.findIndex((x) => x.id === antes) : -1;
    lista.splice(i < 0 ? lista.length : i, 0, alvo);
    const novas = new Map(lista.map((x, k) => [x.id, k]));
    const mudou = lista.filter((x) => x.position !== novas.get(x.id));
    if (!mudou.length) return;
    const antesTodos = exercises;
    setExercises((l) => l.map((x) => (novas.has(x.id) ? { ...x, position: novas.get(x.id)! } : x)));
    if (DEMO) return;
    const res = await Promise.all(mudou.map((x) => supabase!.from("exercises").update({ position: novas.get(x.id) }).eq("id", x.id)));
    if (res.some((r) => r.error)) { setExercises(antesTodos); toast("Não foi possível salvar a nova ordem."); }
  }, [exercises, of, toast]);

  const v = useMemo(() => ({ exercises, of, add, rename, remove, move }), [exercises, of, add, rename, remove, move]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
